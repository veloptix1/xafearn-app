import { createClient } from '@/lib/supabase/client'

/** Page d'ouverture choisie par l'admin : '/accueil' (grille des publications) ou '/dashboard'. */
export async function homeRoute(supabase?: ReturnType<typeof createClient>): Promise<string> {
  try {
    const sb = supabase ?? createClient()
    const { data } = await sb.rpc('get_app_home')
    return data?.page === 'accueil' ? '/accueil' : '/dashboard'
  } catch {
    return '/dashboard'
  }
}
