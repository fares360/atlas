import { createClient } from "./server";

/** The signed-in user, read from the session and never from the request body. */
export async function getCurrentUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  return {
    id: user.id,
    isAdmin: async () => {
      const { data: profile } = await supabase
        .from("profiles")
        .select("is_admin")
        .eq("id", user.id)
        .single();
      return profile?.is_admin === true;
    },
  };
}

/** For admin server actions, which anyone who is signed in could otherwise call. */
export async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user) throw new Error("Unauthorized");
  if (!(await user.isAdmin())) throw new Error("Forbidden: Admins only");
  return user.id;
}
