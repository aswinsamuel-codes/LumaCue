'use client'
import dynamic from 'next/dynamic'
import DataGate from '@/components/DataGate'

// The app (and its stores, which read saved data as they load) loads only after
// DataGate has put LumaCue's database into this browser.
const AppHome = dynamic(() => import('@/components/AppHome'), { ssr: false })

export default function Home() {
  return (
    <DataGate>
      <AppHome />
    </DataGate>
  )
}
