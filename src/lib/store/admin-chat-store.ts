import { create } from 'zustand';
import { createClient } from '@/lib/supabase/client';
import type { Message } from './chat-store';
import { draftMessage, mergeMessage } from './merge-message';

type Profile = { full_name: string | null; phone: string | null; };
type Conversation = {
  id: string;
  user_id: string;
  status: string;
  updated_at: string;
  profiles: Profile | null;
};

interface AdminChatState {
  conversations: Conversation[];
  selectedConversationId: string | null;
  messages: Message[];
  isLoading: boolean;
  
  fetchConversations: () => Promise<void>;
  selectConversation: (id: string) => Promise<void>;
  sendMessage: (content: string, adminId: string) => Promise<void>;
  subscribeToAll: () => () => void;
}

const supabase = createClient();

export const useAdminChatStore = create<AdminChatState>((set, get) => ({
  conversations: [],
  selectedConversationId: null,
  messages: [],
  isLoading: false,

  fetchConversations: async () => {
    // لا نعرض اللودينج هنا عشان لا يحصل "وميض" كل شوية
    const { data, error } = await supabase
      .from('conversations')
      .select('*, profiles(full_name, phone)') 
      .order('updated_at', { ascending: false });

    if (!error && data) {
      set({ conversations: data as unknown as Conversation[] });
    }
  },

  selectConversation: async (id) => {
    set({ selectedConversationId: id, isLoading: true });
    
    // جلب الرسائل القديمة
    const { data } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', id)
      .order('created_at', { ascending: true });
      
    if (data) set({ messages: data as Message[] });
    set({ isLoading: false });
  },

  sendMessage: async (content, adminId) => {
    const { selectedConversationId } = get();
    if (!selectedConversationId) return;

    const draft = draftMessage(selectedConversationId, adminId, content);
    set((state) => ({ messages: [...state.messages, draft] }));

    const { error } = await supabase.from('messages').insert({
      conversation_id: selectedConversationId,
      sender_id: adminId,
      content,
    });
    if (error) {
      console.error('Error sending message:', error);
      set((state) => ({ messages: state.messages.filter((m) => m.id !== draft.id) }));
    }
  },

  // Returns the function that stops listening
  subscribeToAll: () => {
    const channel = supabase
      .channel('admin-dashboard')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          const saved = payload.new as Message;
          if (get().selectedConversationId === saved.conversation_id) {
            set((state) => ({ messages: mergeMessage(state.messages, saved) }));
          }
          // Moves the conversation to the top of the list
          get().fetchConversations();
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  },
}));
