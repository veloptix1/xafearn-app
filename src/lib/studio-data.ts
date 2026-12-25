'use client'
import { createClient } from '@/lib/supabase/client'

export const fmtF = (n: number) => Math.round(Number(n) || 0).toLocaleString('fr-FR') + ' F'

/** Chargement des données réelles du studio (une seule source pour toutes les pages). */
export async function loadStudio() {
  const supabase = createClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return { redirect: true as const, data: null }
  const { data } = await supabase.rpc('monet_studio_me')
  return { redirect: false as const, data }
}
