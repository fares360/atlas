import { create } from 'zustand';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { draftMessage, mergeMessage } from './merge-message';

export type Message = {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  is_read: boolean;
};

interface ChatState {
  messages: Message[];
  conversationId: string | null;
  isLoading: boolean;
  isOpen: boolean;
  
  setIsOpen: (open: boolean) => void;
  fetchMessages: (conversationId: string) => Promise<void>;
  sendMessage: (content: string, userId: string) => Promise<void>;
  subscribeToMessages: (conversationId: string) => void;
  unsubscribe: () => void;
  clearChat: () => Promise<void>;
}

const supabase = createClient();
let channel: RealtimeChannel | null = null;

export const useChatStore = create<ChatState>((set, get) => ({
  messages: [],
  conversationId: null,
  isLoading: false,
  isOpen: false,

  setIsOpen: (open) => set({ isOpen: open }),

  fetchMessages: async (conversationId) => {
    // 1. تنظيف الرسائل القديمة أولاً لتجنب ظهور "شات قديم" بالخطأ
    set({ messages: [], isLoading: true, conversationId });
    
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });

    if (!error && data) {
      set({ messages: data as Message[] });
    }
    set({ isLoading: false });
  },

  sendMessage: async (content, userId) => {
    const { conversationId } = get();
    if (!conversationId) return;

    // إضافة الرسالة محلياً فوراً (Optimistic UI)
    const draft = draftMessage(conversationId, userId, content);
    set((state) => ({ messages: [...state.messages, draft] }));

    const { error } = await supabase.from('messages').insert({
      conversation_id: conversationId,
      sender_id: userId,
      content,
    });

    if (error) {
      console.error('Error sending message:', error);
      // It was not sent, so do not keep showing it as if it was
      set((state) => ({ messages: state.messages.filter((m) => m.id !== draft.id) }));
    }
  },

  subscribeToMessages: (conversationId) => {
    get().unsubscribe();
    channel = supabase
      .channel(`room:${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          set((state) => ({
            messages: mergeMessage(state.messages, payload.new as Message),
          }));
        }
      )
      .subscribe();
  },

  // Only this chat's channel: the admin inbox has its own
  unsubscribe: () => {
    if (channel) supabase.removeChannel(channel);
    channel = null;
  },

  clearChat: async () => {
      const { conversationId } = get();
      if (!conversationId) return;
      
      set({ messages: [] }); // مسح فوري من الشاشة
      await supabase.from('messages').delete().eq('conversation_id', conversationId);
  }
}));