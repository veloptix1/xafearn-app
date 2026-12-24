'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { PublicProfileView } from '@/components/PublicProfileView'
import { createClient } from '@/lib/supabase/client'
import { IconPlay, IconHeart, IconComment, IconCoin } from '@/components/Icons'
import { cloudinaryReady, uploadVideoToCloudinary, MAX_VIDEO_BYTES, videoThumb } from '@/lib/cloudinary'
import ReportButton from '@/components/ReportButton'
import { SITE_URL } from '@/lib/config'

const TIPS = [
  "Soutiens tes créateurs préférés avec des jetons !",
  "Découvre la bibliothèque de séries et gagne des récompenses.",
  "Deviens créateur dans le Studio et monétise tes histoires.",
  "Plus tu reçois de jetons, plus tu montes dans le classement !",
  "Commente les publications qui te plaisent.",
  "Publie du contenu de qualité pour attirer plus d'abonnés.",
  "Recharge ton solde facilement avec le bouton '+ Jetons'.",
  "Partage tes publications sur tes réseaux.",
]

export default function ReseauPage() {
  const [openProfile, setOpenProfile] = useState<string | null>(null)
  const supabase = createClient()
  const router = useRouter()
  
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [profile, setProfile] = useState<any>(null)
  const [posts, setPosts] = useState<any[]>([])
  const [trending, setTrending] = useState<any[]>([])
  const [activeTab, setActiveTab] = useState<'pour-toi' | 'recents' | 'abonnements'>('pour-toi')
  const [netCfg, setNetCfg] = useState<any>({ enabled: true, gifts_enabled: true, max_posts_per_day: 5 })
  const [catFilter, setCatFilter] = useState<string>('all')
  const showGrid = true // grille de vignettes ; un tap ouvre le fil plein écran
  const [newCategory, setNewCategory] = useState<string>('actu')
  const CATEGORIES: { key: string; label: string; icon: string; color: string }[] = [
    { key: 'offre', label: 'Offres', icon: '🏷️', color: 'bg-amber-100 text-amber-700' },
    { key: 'besoin', label: 'Besoins', icon: '🔎', color: 'bg-sky-100 text-sky-700' },
    { key: 'partenariat', label: 'Partenariats', icon: '🤝', color: 'bg-emerald-100 text-emerald-700' },
    { key: 'conseil', label: 'Conseils', icon: '💡', color: 'bg-violet-100 text-violet-700' },
    { key: 'actu', label: 'Actualités', icon: '📰', color: 'bg-slate-100 text-slate-700' },
  ]
  useEffect(() => {
    supabase.rpc('get_network_config').then(({ data }: any) => { if (data) setNetCfg(data) })
  }, [])
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(true)
  const POSTS_PER_PAGE = 10

  const [toast, setToast] = useState<{ message: string, type: 'success' | 'error' | 'info' | 'warning' } | null>(null)
  const showToast = (message: string, type: 'success' | 'error' | 'info' | 'warning' = 'info') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3500)
  }

  useEffect(() => {
    const randomTip = TIPS[Math.floor(Math.random() * TIPS.length)]
    const timer = setTimeout(() => {
      showToast(randomTip, 'info')
    }, 1500)
    return () => clearTimeout(timer)
  }, [])

  // Création de post
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [newText, setNewText] = useState('')
  const [newMedia, setNewMedia] = useState<File | null>(null)
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image')
  const [isUploading, setIsUploading] = useState(false)

  // Interactions
  const [activePost, setActivePost] = useState<any>(null)
  const [coinAmount, setCoinAmount] = useState(10)
  const [isSending, setIsSending] = useState(false)
  const [activeCommentPost, setActiveCommentPost] = useState<any>(null)
  const [comments, setComments] = useState<any[]>([])
  const [newComment, setNewComment] = useState('')
  const [isCommenting, setIsCommenting] = useState(false)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [editingPost, setEditingPost] = useState<any>(null)
  const [editText, setEditText] = useState('')
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null)

  useEffect(() => {
    loadInitialData()
  }, [activeTab])

  async function loadInitialData() {
    setLoading(true)
    setPage(0)
    setHasMore(true)
    
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return router.push('/login')

    const { data: prof } = await supabase.from('profiles').select('*').eq('id', user.id).single()
    if (!prof) return router.push('/login')
    setProfile(prof)

    const { data: topPosts } = await supabase.from('posts').select('user_id, total_coins_received, profiles(full_name)').order('total_coins_received', { ascending: false }).limit(20)
    const uniqueCreators = new Map()
    topPosts?.forEach(p => {
      if (!uniqueCreators.has(p.user_id) && (p.profiles as any)?.full_name) {
        uniqueCreators.set(p.user_id, { id: p.user_id, name: (p.profiles as any).full_name, coins: p.total_coins_received })
      }
    })
    setTrending(Array.from(uniqueCreators.values()).slice(0, 8))

    await fetchPosts(prof, 0)
    setLoading(false)
  }

  async function fetchPosts(prof: any, pageNumber: number) {
    const from = pageNumber * POSTS_PER_PAGE
    const to = from + POSTS_PER_PAGE - 1
    let query = supabase.from('posts').select('*, profiles(full_name)')

    if (activeTab === 'recents') {
      query = query.order('created_at', { ascending: false })
    } else if (activeTab === 'abonnements') {
      const { data: follows } = await supabase.from('follows').select('following_id').eq('follower_id', prof.id)
      const followingIds = follows?.map(f => f.following_id) || []
      if (followingIds.length === 0) {
        setPosts([]); setHasMore(false); return
      }
      query = query.in('user_id', followingIds).order('created_at', { ascending: false })
    } else {
      query = query.order('created_at', { ascending: false })
    }

    query = query.range(from, to)
    const { data: p } = await query

    if (p && p.length > 0) {
      const postsWithCounts = await Promise.all(p.map(async (post) => {
        const { count } = await supabase.from('post_comments').select('*', { count: 'exact', head: true }).eq('post_id', post.id)
        return { ...post, comments_count: count || 0 }
      }))

      if (activeTab === 'pour-toi') {
        postsWithCounts.sort((a, b) => {
          const scoreA = (a.total_coins_received || 0) * 3 + (a.comments_count || 0) * 2
          const scoreB = (b.total_coins_received || 0) * 3 + (b.comments_count || 0) * 2
          return scoreB - scoreA
        })
      }

      if (pageNumber === 0) setPosts(postsWithCounts)
      else setPosts(prev => [...prev, ...postsWithCounts])
      setHasMore(p.length === POSTS_PER_PAGE)
    } else {
      if (pageNumber === 0) setPosts([])
      setHasMore(false)
    }
  }

  const sentinelRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const el = sentinelRef.current
    if (!el || !hasMore || posts.length === 0) return
    const io = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting && !loadingMore && hasMore) void loadMore()
    }, { rootMargin: '300px' })
    io.observe(el)
    return () => io.disconnect()
  }, [hasMore, loadingMore, posts.length])

  const loadMore = async () => {
    if (loadingMore || !hasMore) return
    setLoadingMore(true)
    const nextPage = page + 1
    setPage(nextPage)
    await fetchPosts(profile, nextPage)
    setLoadingMore(false)
  }

  const compressImage = (file: File): Promise<Blob> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.readAsDataURL(file)
      reader.onload = (event) => {
        const img = new Image()
        img.src = event.target?.result as string
        img.onload = () => {
          const canvas = document.createElement('canvas')
          let width = img.width; let height = img.height
          const MAX_SIZE = 800
          if (width > height && width > MAX_SIZE) { height *= MAX_SIZE / width; width = MAX_SIZE }
          else if (height > MAX_SIZE) { width *= MAX_SIZE / height; height = MAX_SIZE }
          canvas.width = width; canvas.height = height
          const ctx = canvas.getContext('2d')
          ctx?.drawImage(img, 0, 0, width, height)
          canvas.toBlob((blob) => { if (blob) resolve(blob); else reject('Erreur') }, 'image/jpeg', 0.7)
        }
      }
    })
  }

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newText && !newMedia) return showToast('Ajoute du texte ou un média.', 'warning')

    if (mediaType === 'video' && newMedia) {
      const video = document.createElement('video')
      video.preload = 'metadata'
      video.onloadedmetadata = async () => {
        window.URL.revokeObjectURL(video.src)
        if (video.duration > 120) return showToast('La vidéo ne doit pas dépasser 2 minutes.', 'error')
        await uploadPost()
      }
      video.src = URL.createObjectURL(newMedia)
      return
    }
    await uploadPost()
  }

  const uploadPost = async () => {
    setIsUploading(true)
    try {
      let mediaUrl = null
      if (newMedia) {
        if (mediaType === 'video' && newMedia.size > MAX_VIDEO_BYTES) throw new Error('Vidéo trop lourde (100 Mo maximum).')
        if (mediaType === 'video' && cloudinaryReady()) {
          // Vidéos : Cloudinary (diffusion rapide, moins de données)
          mediaUrl = await uploadVideoToCloudinary(newMedia)
        } else {
          // Images, ou vidéo si Cloudinary n'est pas configuré : comportement inchangé
          const blob = mediaType === 'image' ? await compressImage(newMedia) : newMedia
          const fileName = `post-${profile.id}-${Date.now()}.${mediaType === 'image' ? 'jpg' : 'mp4'}`
          const { error: uploadError } = await supabase.storage.from('campaign-images').upload(fileName, blob)
          if (uploadError) throw uploadError
          const { data } = supabase.storage.from('campaign-images').getPublicUrl(fileName)
          mediaUrl = data.publicUrl
        }
      }

      const { error: postErr } = await supabase.from('posts').insert({
        user_id: profile.id,
        content_type: newMedia ? mediaType : 'text',
        text_content: newText,
        image_url: mediaUrl,
        category: newCategory
      })
      if (postErr) throw postErr

      showToast('Publication réussie !', 'success')
      setIsCreateOpen(false)
      setNewText(''); setNewMedia(null)
      loadInitialData()
    } catch (err) {
      showToast('Erreur lors de la publication.', 'error')
    }
    setIsUploading(false)
  }

  const handleSendCoins = async () => {
    if (!activePost) return
    if ((profile.coins_balance || 0) < coinAmount) return showToast('Solde insuffisant.', 'error')
    setIsSending(true)
    try {
      const { error } = await supabase.rpc('send_coins', { p_sender_id: profile.id, p_receiver_id: activePost.user_id, p_post_id: activePost.id, p_amount: coinAmount })
      if (error) throw error

      await supabase.from('notifications').insert({
        user_id: activePost.user_id, title: 'Jetons reçus', 
        message: `Tu as reçu ${coinAmount} jetons de ${profile.full_name}.`,
        link: '/dashboard/jetons/retirer'
      })

      showToast(`${coinAmount} jetons envoyés !`, 'success')
      setActivePost(null)
      setPosts(posts.map(p => p.id === activePost.id ? { ...p, total_coins_received: (p.total_coins_received || 0) + coinAmount } : p))
      setProfile({ ...profile, coins_balance: profile.coins_balance - coinAmount })
    } catch (err: any) {
      showToast('Erreur: ' + err.message, 'error')
    }
    setIsSending(false)
  }

  const handleShare = async (post: any) => {
    const shareUrl = `${SITE_URL}/u/#${post.user_id}`
    const shareText = post.text_content 
      ? `Découvre cette publication de ${post.profiles?.full_name} sur XAFEARN !` 
      : `Découvre le profil de ${post.profiles?.full_name} sur XAFEARN`

    try {
      const { Share } = await import('@capacitor/share')
      await Share.share({
        title: 'XAFEARN',
        text: shareText,
        url: shareUrl,
        dialogTitle: 'Partager avec...'
      })
    } catch (err) {
      if (navigator.share) {
        try {
          await navigator.share({ title: 'XAFEARN', text: shareText, url: shareUrl })
          return
        } catch (e) {}
      }
      await navigator.clipboard.writeText(shareUrl)
      showToast('Lien copié !', 'success')
    }
  }

  const openComments = async (post: any) => {
    setActiveCommentPost(post)
    const { data } = await supabase.from('post_comments').select('*, profiles(full_name)').eq('post_id', post.id).order('created_at', { ascending: true })
    setComments(data || [])
  }

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newComment.trim()) return
    setIsCommenting(true)
    try {
      await supabase.from('post_comments').insert({ post_id: activeCommentPost.id, user_id: profile.id, content: newComment.trim() })

      if (activeCommentPost.user_id !== profile.id) {
        await supabase.from('notifications').insert({
          user_id: activeCommentPost.user_id, title: 'Nouveau commentaire',
          message: `${profile.full_name} a commenté ta publication.`, link: '/dashboard/reseau'
        })
      }

      setNewComment('')
      const { data } = await supabase.from('post_comments').select('*, profiles(full_name)').eq('post_id', activeCommentPost.id).order('created_at', { ascending: true })
      setComments(data || [])
      setPosts(posts.map(p => p.id === activeCommentPost.id ? { ...p, comments_count: (p.comments_count || 0) + 1 } : p))
    } catch (err) {
      showToast('Erreur commentaire.', 'error')
    }
    setIsCommenting(false)
  }

  const handleDeletePost = async () => {
    if (!deletingPostId) return
    try {
      const { error } = await supabase.from('posts').delete().eq('id', deletingPostId)
      if (error) throw error
      setPosts(posts.filter(p => p.id !== deletingPostId))
      showToast('Publication supprimée.', 'success')
      setDeletingPostId(null)
    } catch (err) {
      showToast('Erreur suppression.', 'error')
    }
  }

  const handleUpdatePost = async () => {
    if (!editingPost || !editText.trim()) return
    try {
      const { error } = await supabase.from('posts').update({ text_content: editText }).eq('id', editingPost.id)
      if (error) throw error
      setPosts(posts.map(p => p.id === editingPost.id ? { ...p, text_content: editText } : p))
      showToast('Publication modifiée !', 'success')
      setEditingPost(null)
    } catch (err) {
      showToast('Erreur modification.', 'error')
    }
  }

  if (loading) return (
    <div className="min-h-dvh bg-gradient-to-br from-sky-50 via-white to-purple-50 flex flex-col items-center justify-center">
      <div className="w-10 h-10 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin mb-4"></div>
      <p className="text-slate-500 font-bold text-sm">Chargement...</p>
    </div>
  )

  return (
    <main className="min-h-dvh bg-gradient-to-br from-sky-50 via-white to-purple-50 relative">
      {openProfile && (
        <div className="fixed inset-0 z-[200] bg-slate-50 overflow-y-auto">
          <div className="sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-slate-200 px-4 py-3 flex items-center gap-3" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>
            <button onClick={() => setOpenProfile(null)} aria-label="Fermer" className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center active:bg-slate-200">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
            </button>
            <span className="font-bold text-slate-900">Profil</span>
          </div>
          <PublicProfileView key={openProfile} userId={openProfile} />
        </div>
      )}
      
      {/* TOAST */}
      {toast && (
        <div className={`fixed top-20 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 rounded-2xl shadow-2xl font-bold text-sm text-white flex items-center gap-2 w-[90%] max-w-sm animate-in slide-in-from-top duration-300 ${
          toast.type === 'success' ? 'bg-gradient-to-r from-emerald-500 to-green-500' : 
          toast.type === 'error' ? 'bg-gradient-to-r from-red-500 to-rose-500' : 
          toast.type === 'warning' ? 'bg-gradient-to-r from-amber-500 to-orange-500' : 
          'bg-gradient-to-r from-slate-800 to-slate-900'
        }`}>
          {toast.type === 'success' && <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" /></svg>}
          {toast.type === 'error' && <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
          {toast.type === 'warning' && <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>}
          {toast.type === 'info' && <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
          <span className="flex-1 leading-tight">{toast.message}</span>
        </div>
      )}

      {/* HEADER */}
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-xl border-b border-slate-200/50 px-4 py-3 flex justify-between items-center shadow-sm">
        <button onClick={() => router.push('/dashboard')} className="text-slate-700 bg-slate-100 p-2.5 rounded-full active:bg-slate-200 transition shrink-0">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </button>
        
        <div className="flex-1 mx-2 overflow-x-auto no-scrollbar">
          <div className="flex gap-1 text-xs font-bold bg-slate-100 p-1 rounded-full w-max">
            <button onClick={() => setActiveTab('pour-toi')} className={`px-3 py-1.5 rounded-full transition whitespace-nowrap ${activeTab === 'pour-toi' ? 'bg-white text-sky-600 shadow-sm' : 'text-slate-500'}`}>Pour toi</button>
            <button onClick={() => setActiveTab('recents')} className={`px-3 py-1.5 rounded-full transition whitespace-nowrap ${activeTab === 'recents' ? 'bg-white text-sky-600 shadow-sm' : 'text-slate-500'}`}>Récents</button>
            <button onClick={() => setActiveTab('abonnements')} className={`px-3 py-1.5 rounded-full transition whitespace-nowrap ${activeTab === 'abonnements' ? 'bg-white text-sky-600 shadow-sm' : 'text-slate-500'}`}>Abos</button>
            <button onClick={() => router.push('/fil')} className="px-3 py-1.5 rounded-full transition whitespace-nowrap text-sky-600">▶ Fil vidéo</button>
            <button onClick={() => router.push('/series')} className="px-3 py-1.5 rounded-full transition whitespace-nowrap bg-purple-100 text-purple-700 flex items-center gap-1">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>
              Séries
            </button>
          </div>
        </div>

        <button onClick={() => router.push('/fil')} aria-label="Fil vidéo" className="w-9 h-9 bg-gradient-to-br from-sky-500 to-indigo-600 text-white rounded-full flex items-center justify-center shadow-md shrink-0 active:scale-95 transition"><IconPlay size={16} /></button>
        <button onClick={() => router.push('/dashboard/jetons/acheter')} className="w-9 h-9 bg-gradient-to-br from-amber-400 to-orange-500 text-white rounded-full flex items-center justify-center shadow-md active:scale-95 transition shrink-0">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" /></svg>
        </button>
      </header>

      {/* STORIES */}
      {trending.length > 0 && (
        <div className="bg-white/50 backdrop-blur-sm border-b border-slate-200/50 py-3">
          <div className="px-4 flex gap-4 overflow-x-auto no-scrollbar">
            {trending.map((creator) => (
              <button key={creator.id} onClick={() => setOpenProfile(creator.id)} className="flex flex-col items-center gap-1.5 shrink-0 active:scale-95 transition">
                <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-cyan-400 via-blue-500 to-purple-500 p-0.5 shadow-md">
                  <div className="w-full h-full bg-white rounded-full flex items-center justify-center font-black text-xl text-slate-800">
                    {creator.name.charAt(0)}
                  </div>
                </div>
                <p className="text-[10px] font-bold text-slate-700 w-16 truncate text-center">{creator.name.split(' ')[0]}</p>
                <div className="bg-amber-100 text-amber-700 text-[9px] font-bold px-2 py-0.5 rounded-full -mt-1 flex items-center gap-0.5">
                  <svg className="w-2.5 h-2.5" fill="currentColor" viewBox="0 0 20 20"><path d="M8.433 7.418c.155-.103.346-.196.567-.267v1.698a2.305 2.305 0 01-.567-.267C8.07 8.34 8 8.114 8 8c0-.114.07-.34.433-.582zM11 12.849v-1.698c.22.071.412.164.567.267.364.243.433.468.433.582 0 .114-.07.34-.433.582a2.305 2.305 0 01-.567.267z" /><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-13a1 1 0 10-2 0v.092a4.535 4.535 0 00-1.676.662C6.602 6.234 6 7.009 6 8c0 .99.602 1.765 1.324 2.246.48.32 1.054.545 1.676.662v1.941c-.391-.127-.68-.317-.843-.504a1 1 0 10-1.51 1.31c.562.649 1.413 1.076 2.353 1.253V15a1 1 0 102 0v-.092a4.535 4.535 0 001.676-.662C13.398 13.766 14 12.991 14 12c0-.99-.602-1.765-1.324-2.246A4.535 4.535 0 0011 9.092V7.151c.391.127.68.317.843.504a1 1 0 101.511-1.31c-.563-.649-1.413-1.076-2.354-1.253V5z" clipRule="evenodd" /></svg>
                  {creator.coins}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* POSTS */}
      <div className="pt-3 pb-6">
        {!netCfg.enabled && (
        <div className="mx-4 mt-3 bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs font-bold text-amber-800">Le réseau est temporairement fermé. Tu peux toujours consulter les publications.</div>
      )}
      <div className="mx-4 mt-3 flex gap-2 overflow-x-auto no-scrollbar pb-1">
        <button onClick={() => setCatFilter('all')} className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold ${catFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>Tout</button>
        {CATEGORIES.map((c) => (
          <button key={c.key} onClick={() => setCatFilter(c.key)} className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold ${catFilter === c.key ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>{c.icon} {c.label}</button>
        ))}
      </div>
      {posts.length === 0 && !loading ? (
          <div className="h-[60vh] flex flex-col items-center justify-center text-center px-6">
            <div className="w-20 h-20 bg-gradient-to-br from-sky-100 to-purple-100 rounded-full flex items-center justify-center mb-4">
              <svg className="w-10 h-10 text-sky-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" /></svg>
            </div>
            <h3 className="font-black text-lg mb-1 text-slate-800">
              {activeTab === 'abonnements' ? 'Tu ne suis encore personne' : activeTab === 'recents' ? 'Aucune publication récente' : 'Pas encore de publication à découvrir'}
            </h3>
            <p className="text-slate-500 text-sm max-w-xs">
              {activeTab === 'abonnements'
                ? 'Suis des créateurs depuis le fil « Pour toi » : leurs publications apparaîtront ici.'
                : activeTab === 'recents'
                ? 'Les publications les plus récentes apparaîtront ici dès qu’elles seront partagées.'
                : 'Partage ta première publication : elle peut être vue par toute la communauté.'}
            </p>
            {activeTab === 'abonnements' && (
              <button onClick={() => setActiveTab('pour-toi')} className="mt-4 px-5 py-2.5 bg-gradient-to-r from-sky-400 to-blue-600 text-white text-sm font-bold rounded-full">Découvrir des créateurs</button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {showGrid ? (
              <div className="grid grid-cols-2 gap-2 px-3 pb-24">
                {posts.filter((p) => catFilter === 'all' || p.category === catFilter).map((post) => (
                  <button key={post.id} onClick={() => router.push(`/fil#${post.id}`)} className="relative aspect-[9/14] rounded-2xl overflow-hidden bg-gradient-to-br from-slate-700 via-indigo-900 to-slate-900 text-left shadow-md active:scale-[0.98] transition">
                    {post.content_type === 'video' && post.image_url ? (
                      <>{videoThumb(post.image_url) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={videoThumb(post.image_url) as string} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                      ) : (
                        <video src={`${post.image_url}#t=0.1`} muted playsInline preload="none" className="absolute inset-0 h-full w-full object-cover" />
                      )}</>
                    ) : post.content_type === 'image' && post.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={post.image_url} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                    ) : (
                      <div className="absolute inset-0 bg-gradient-to-br from-sky-600 via-indigo-700 to-slate-900 p-4 flex items-center justify-center text-center text-white font-black text-sm">{post.text_content}</div>
                    )}
                    <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/85 to-transparent pointer-events-none" />
                    <span className="absolute top-2 left-2 text-[9px] font-black bg-black/50 text-white px-1.5 py-0.5 rounded-md">XAFEARN</span>
                    <div className="absolute left-2 right-2 bottom-2 text-white space-y-1">
                      <p className="font-black text-xs truncate">@{post.profiles?.full_name}</p>
                      {post.text_content && post.content_type !== 'text' && <p className="text-[11px] line-clamp-2 text-white/90">{post.text_content}</p>}
                      <div className="flex gap-2.5 text-[11px] font-bold pt-0.5">
                        <span className="inline-flex items-center gap-1"><IconHeart size={13} />{post.likes_count ?? 0}</span>
                        <span className="inline-flex items-center gap-1"><IconComment size={13} />{post.comments_count ?? 0}</span>
                        <span className="inline-flex items-center gap-1 text-amber-300"><IconCoin size={13} />{post.total_coins_received ?? 0}</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (<>
            {posts.filter((p) => catFilter === 'all' || p.category === catFilter).map(post => (
              <div key={post.id} className="bg-white rounded-3xl overflow-hidden shadow-md border border-slate-100 mx-3">
                
                <div className="flex items-center justify-between p-3">
                  <button onClick={() => setOpenProfile(post.user_id)} className="flex items-center gap-3 active:opacity-70 transition flex-1 min-w-0 text-left">
                    <div className="w-10 h-10 bg-gradient-to-br from-cyan-400 to-blue-500 rounded-full flex items-center justify-center font-bold text-white shadow-sm shrink-0">
                      {post.profiles?.full_name?.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-slate-900 truncate">@{post.profiles?.full_name}</p>
                      <p className="text-[10px] text-slate-400">Publication</p>
                    </div>
                  </button>
                  
                  {post.user_id === profile?.id && (
                    <div className="relative shrink-0">
                      <button onClick={() => setOpenMenuId(openMenuId === post.id ? null : post.id)} className="p-2 text-slate-400 active:text-slate-900">
                        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/></svg>
                      </button>
                      {openMenuId === post.id && (
                        <div className="absolute right-0 top-full mt-1 w-32 bg-white border border-slate-200 rounded-xl shadow-xl z-20">
                          <button onClick={() => { setEditingPost(post); setEditText(post.text_content); setOpenMenuId(null); }} className="w-full text-left px-4 py-3 text-sm text-slate-700 active:bg-slate-50 rounded-t-xl border-b border-slate-100">Modifier</button>
                          <button onClick={() => { setDeletingPostId(post.id); setOpenMenuId(null); }} className="w-full text-left px-4 py-3 text-sm text-red-500 active:bg-slate-50 rounded-b-xl">Supprimer</button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {post.content_type === 'image' && post.image_url && (
                  <div className="relative w-full bg-slate-100 flex justify-center">
                    <img src={post.image_url} className="w-full h-auto max-h-[60vh] object-contain" alt="Post" />
                  </div>
                )}
                {post.content_type === 'video' && post.image_url && (
                  <div className="relative w-full bg-black" style={{ aspectRatio: '9/16', maxHeight: '60vh' }}>
                    <video src={post.image_url} controls playsInline className="w-full h-full object-cover" />
                  </div>
                )}

                <div className="p-4">
                  <p className="text-sm text-slate-700 mb-3 whitespace-pre-wrap leading-relaxed">{post.text_content}</p>
                  
                  <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                    <div className="flex gap-5">
                      <button onClick={() => openComments(post)} className="flex items-center gap-1.5 text-slate-500 active:text-sky-500 transition">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
                        <span className="font-bold text-xs">{post.comments_count || 0}</span>
                      </button>
                      
                      <button onClick={() => handleShare(post)} className="flex items-center gap-1.5 text-slate-500 active:text-purple-500 transition">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" /></svg>
                      </button>
                      {post.user_id !== profile?.id && <ReportButton type="post" targetId={post.id} />}
                    </div>
                    
                    <button onClick={() => { setActivePost(post); setCoinAmount(10); }} className="flex items-center gap-1.5 bg-amber-50 text-amber-600 px-3 py-1.5 rounded-full font-bold text-xs active:bg-amber-100 border border-amber-200 transition">
                      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path d="M8.433 7.418c.155-.103.346-.196.567-.267v1.698a2.305 2.305 0 01-.567-.267C8.07 8.34 8 8.114 8 8c0-.114.07-.34.433-.582zM11 12.849v-1.698c.22.071.412.164.567.267.364.243.433.468.433.582 0 .114-.07.34-.433.582a2.305 2.305 0 01-.567.267z" /><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-13a1 1 0 10-2 0v.092a4.535 4.535 0 00-1.676.662C6.602 6.234 6 7.009 6 8c0 .99.602 1.765 1.324 2.246.48.32 1.054.545 1.676.662v1.941c-.391-.127-.68-.317-.843-.504a1 1 0 10-1.51 1.31c.562.649 1.413 1.076 2.353 1.253V15a1 1 0 102 0v-.092a4.535 4.535 0 001.676-.662C13.398 13.766 14 12.991 14 12c0-.99-.602-1.765-1.324-2.246A4.535 4.535 0 0011 9.092V7.151c.391.127.68.317.843.504a1 1 0 101.511-1.31c-.563-.649-1.413-1.076-2.354-1.253V5z" clipRule="evenodd" /></svg>
                      {post.total_coins_received || 0}
                    </button>
                  </div>
                </div>
              </div>
            ))}
</>)}
          </div>
        )}

        {hasMore && posts.length > 0 && (
          <div ref={sentinelRef} className="flex justify-center py-6">
            <button onClick={loadMore} disabled={loadingMore} className="px-6 py-2.5 bg-white border border-slate-200 text-slate-600 text-sm font-bold rounded-full active:bg-slate-50 shadow-sm transition disabled:opacity-50">
              {loadingMore ? 'Chargement...' : 'Charger plus'}
            </button>
          </div>
        )}
      </div>

      {/* BOUTON FLOTTANT CRÉATION */}
      <button onClick={() => setIsCreateOpen(true)} className="fixed bottom-24 right-4 z-50 w-14 h-14 bg-gradient-to-tr from-sky-400 to-blue-600 rounded-full flex items-center justify-center shadow-lg shadow-blue-500/50 active:scale-90 transition">
        <svg className="w-7 h-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" /></svg>
      </button>

      {/* MODALS */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md p-6 shadow-2xl animate-in slide-in-from-bottom duration-300">
            <div className="flex justify-between items-center mb-4">
              <h2 className="font-black text-lg">Nouvelle publication</h2>
              <button onClick={() => setIsCreateOpen(false)} className="p-2 bg-slate-100 rounded-full text-slate-500">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <form onSubmit={handleCreatePost} className="space-y-4">
              <div>
                <p className="text-xs font-bold text-slate-500 uppercase mb-2">Type de publication</p>
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.map((c) => (
                    <button key={c.key} type="button" onClick={() => setNewCategory(c.key)} className={`px-3 py-1.5 rounded-full text-xs font-bold transition ${newCategory === c.key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>{c.icon} {c.label}</button>
                  ))}
                </div>
              </div>
              <textarea placeholder="Quoi de neuf ?" value={newText} onChange={e => setNewText(e.target.value)} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm resize-none focus:border-sky-400 outline-none" rows={3} />
              <div className="flex gap-2">
                <button type="button" onClick={() => setMediaType('image')} className={`flex-1 py-2 rounded-lg font-bold text-sm transition ${mediaType === 'image' ? 'bg-sky-50 text-sky-600 border-2 border-sky-400' : 'bg-slate-100 text-slate-500'}`}>Image</button>
                <button type="button" onClick={() => setMediaType('video')} className={`flex-1 py-2 rounded-lg font-bold text-sm transition ${mediaType === 'video' ? 'bg-sky-50 text-sky-600 border-2 border-sky-400' : 'bg-slate-100 text-slate-500'}`}>Vidéo (25s)</button>
              </div>
              <div className="border-2 border-dashed border-slate-200 rounded-xl p-4 text-center relative active:bg-slate-50 transition">
                <input type="file" accept={mediaType === 'image' ? 'image/*' : 'video/*'} onChange={e => setNewMedia(e.target.files?.[0] || null)} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
                {newMedia ? <p className="text-sm text-emerald-600 font-bold">Fichier prêt</p> : <p className="text-sm text-slate-500">Ajouter un fichier</p>}
              </div>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setIsCreateOpen(false)} className="flex-1 py-3.5 bg-slate-100 text-slate-700 font-bold rounded-xl">Annuler</button>
                <button type="submit" disabled={isUploading} className="flex-1 py-3.5 bg-gradient-to-r from-sky-400 to-blue-600 text-white font-bold rounded-xl disabled:opacity-50 shadow-md">
                  {isUploading ? 'Envoi...' : 'Publier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {activePost && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-sm p-6 shadow-2xl animate-in slide-in-from-bottom duration-300">
            <h2 className="text-xl font-black mb-2 text-center">Soutenir @{activePost.profiles?.full_name}</h2>
            <p className="text-sm text-slate-500 text-center mb-6">Solde : <strong className="text-amber-500">{profile?.coins_balance || 0} jetons</strong></p>
            <div className="grid grid-cols-2 gap-2 mb-6">
              {[10, 50, 100, 500].map(amount => (
                <button key={amount} onClick={() => setCoinAmount(amount)} className={`py-3.5 rounded-xl font-bold border-2 transition flex items-center justify-center gap-1.5 ${coinAmount === amount ? 'border-amber-400 bg-amber-50 text-amber-600' : 'border-slate-200 text-slate-600'}`}>
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path d="M8.433 7.418c.155-.103.346-.196.567-.267v1.698a2.305 2.305 0 01-.567-.267C8.07 8.34 8 8.114 8 8c0-.114.07-.34.433-.582zM11 12.849v-1.698c.22.071.412.164.567.267.364.243.433.468.433.582 0 .114-.07.34-.433.582a2.305 2.305 0 01-.567.267z" /><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-13a1 1 0 10-2 0v.092a4.535 4.535 0 00-1.676.662C6.602 6.234 6 7.009 6 8c0 .99.602 1.765 1.324 2.246.48.32 1.054.545 1.676.662v1.941c-.391-.127-.68-.317-.843-.504a1 1 0 10-1.51 1.31c.562.649 1.413 1.076 2.353 1.253V15a1 1 0 102 0v-.092a4.535 4.535 0 001.676-.662C13.398 13.766 14 12.991 14 12c0-.99-.602-1.765-1.324-2.246A4.535 4.535 0 0011 9.092V7.151c.391.127.68.317.843.504a1 1 0 101.511-1.31c-.563-.649-1.413-1.076-2.354-1.253V5z" clipRule="evenodd" /></svg>
                  {amount}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <button onClick={() => setActivePost(null)} className="flex-1 py-3.5 bg-slate-100 text-slate-700 font-bold rounded-xl">Annuler</button>
              <button onClick={handleSendCoins} disabled={isSending} className="flex-1 py-3.5 bg-gradient-to-r from-amber-400 to-orange-500 text-white font-bold rounded-xl disabled:opacity-50 shadow-md">
                {isSending ? 'Envoi...' : 'Envoyer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {activeCommentPost && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-900/60 backdrop-blur-sm" onClick={() => setActiveCommentPost(null)}>
          <div className="bg-white w-full max-w-md rounded-t-3xl p-4 max-h-[80vh] flex flex-col shadow-2xl animate-in slide-in-from-bottom duration-300" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-100">
              <h3 className="font-black text-lg">{comments.length} commentaires</h3>
              <button onClick={() => setActiveCommentPost(null)} className="p-2 bg-slate-100 rounded-full text-slate-500">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-4 mb-4">
              {comments.map(c => (
                <div key={c.id} className="flex gap-3">
                  <div className="w-8 h-8 bg-gradient-to-br from-sky-100 to-blue-100 rounded-full flex items-center justify-center text-xs font-bold text-sky-600 shrink-0">{c.profiles?.full_name?.charAt(0)}</div>
                  <div className="bg-slate-50 p-3 rounded-2xl rounded-tl-none flex-1">
                    <p className="text-xs font-bold text-slate-700 mb-0.5">{c.profiles?.full_name}</p>
                    <p className="text-sm text-slate-800">{c.content}</p>
                  </div>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddComment} className="flex gap-2">
              <input type="text" placeholder="Ajouter un commentaire..." value={newComment} onChange={e => setNewComment(e.target.value)} className="flex-1 p-3 bg-slate-50 border border-slate-200 rounded-full text-sm outline-none focus:border-sky-400" />
              <button type="submit" disabled={isCommenting || !newComment.trim()} className="px-5 py-3 bg-sky-500 text-white font-bold text-sm rounded-full disabled:opacity-50">Publier</button>
            </form>
          </div>
        </div>
      )}

      {editingPost && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md p-6 shadow-2xl animate-in slide-in-from-bottom duration-300">
            <h2 className="font-black text-lg mb-4">Modifier la publication</h2>
            <textarea value={editText} onChange={e => setEditText(e.target.value)} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm resize-none mb-4 focus:border-sky-400 outline-none" rows={4} />
            <div className="flex gap-2">
              <button onClick={() => setEditingPost(null)} className="flex-1 py-3.5 bg-slate-100 text-slate-700 font-bold rounded-xl">Annuler</button>
              <button onClick={handleUpdatePost} className="flex-1 py-3.5 bg-sky-500 text-white font-bold rounded-xl">Enregistrer</button>
            </div>
          </div>
        </div>
      )}

      {deletingPostId && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl w-full max-w-sm p-6 text-center shadow-2xl">
            <div className="w-16 h-16 bg-red-50 text-red-500 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
            </div>
            <h3 className="font-black text-lg mb-2">Supprimer cette publication ?</h3>
            <p className="text-sm text-slate-500 mb-6">Cette action est irréversible.</p>
            <div className="flex gap-2">
              <button onClick={() => setDeletingPostId(null)} className="flex-1 py-3.5 bg-slate-100 text-slate-700 font-bold rounded-xl">Annuler</button>
              <button onClick={handleDeletePost} className="flex-1 py-3.5 bg-red-500 text-white font-bold rounded-xl shadow-md">Supprimer</button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
