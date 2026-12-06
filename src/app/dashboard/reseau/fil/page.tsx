'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

export default function AncienFil() {
  const router = useRouter()
  useEffect(() => { router.replace('/fil') }, [router])
  return null
}
