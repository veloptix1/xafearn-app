// Types et petites fonctions partagées par les pages « Formations » (élèves, formateurs, admin)

export const LEVELS: { key: string; label: string }[] = [
  { key: 'debutant', label: 'Débutant' },
  { key: 'intermediaire', label: 'Intermédiaire' },
  { key: 'avance', label: 'Avancé' },
  { key: 'tous', label: 'Tous niveaux' },
]

export const levelLabel = (k?: string | null) => LEVELS.find((l) => l.key === k)?.label ?? 'Tous niveaux'

export const CONTENT_TYPES: { key: string; label: string; icon: string }[] = [
  { key: 'video', label: 'Vidéo', icon: '🎬' },
  { key: 'text', label: 'Texte / article', icon: '📝' },
  { key: 'image', label: 'Images / diapositives', icon: '🖼️' },
]

export type FormationSettings = {
  enabled: boolean
  categories: string[]
  free_lessons: number
  min_price: number
  max_price: number
  max_video_minutes: number
  reviews_enabled: boolean
  certificates_enabled: boolean
  bundle_discount_pct: number
  commission_pct: number
  require_approval: boolean
  title: string
  subtitle: string
}

export const DEFAULT_SETTINGS: FormationSettings = {
  enabled: true,
  categories: ['Général'],
  free_lessons: 2,
  min_price: 3,
  max_price: 500,
  max_video_minutes: 59,
  reviews_enabled: true,
  certificates_enabled: true,
  bundle_discount_pct: 15,
  commission_pct: 20,
  require_approval: true,
  title: 'Formations',
  subtitle: 'Apprends, enseigne et gagne',
}

export type FormationCard = {
  id: string
  title: string
  description: string | null
  cover_url: string | null
  category: string | null
  content_type: string | null
  level: string
  language: string
  featured: boolean
  rating_avg: number
  rating_count: number
  students_count: number
  creator_name: string
  lessons: number
  free_lessons: number
  min_price: number | null
  created_at: string
}

export type Lesson = {
  id: string
  episode_number: number
  title: string
  summary: string | null
  is_free: boolean
  price_in_coins: number
  duration_minutes: number | null
  has_resource: boolean
}

export type FormationDetail = {
  success: boolean
  error?: string
  formation: {
    id: string
    title: string
    description: string | null
    cover_url: string | null
    category: string | null
    content_type: string | null
    level: string
    language: string
    objectives: string | null
    requirements: string | null
    rating_avg: number
    rating_count: number
    students_count: number
    creator_id: string
    creator_name: string
    is_published: boolean
    moderation_status: string
  }
  lessons: Lesson[]
  unlocked_ids: string[]
  done_ids: string[]
  is_favorite: boolean
  my_review: { id: string; rating: number; comment: string | null } | null
  certificate_code: string | null
  is_owner: boolean
  is_admin: boolean
  reviews_enabled: boolean
  certificates_enabled: boolean
  bundle: { count: number; full_price: number; discount_pct: number; price: number }
}

export type Review = { id: string; rating: number; comment: string | null; created_at: string; name: string; mine: boolean }

export function fmtDuration(min?: number | null): string {
  if (!min || min <= 0) return ''
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} h ${m}` : `${h} h`
}

export const fmtNum = (n: number) => Number(n || 0).toLocaleString('fr-FR')

export function splitLines(text?: string | null): string[] {
  return (text || '')
    .split('\n')
    .map((l) => l.replace(/^[-•*✓\s]+/, '').trim())
    .filter(Boolean)
}

export const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  approved: { label: 'Validée', cls: 'bg-emerald-100 text-emerald-700' },
  pending: { label: 'En attente de validation', cls: 'bg-amber-100 text-amber-700' },
  rejected: { label: 'Refusée', cls: 'bg-rose-100 text-rose-700' },
  suspended: { label: 'Suspendue', cls: 'bg-slate-200 text-slate-700' },
}
