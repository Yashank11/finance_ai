import { useEffect, useState } from 'react'

export function useTheme(): [boolean, () => void] {
  const [dark, setDark] = useState(() => localStorage.getItem('tell-theme') === 'after-hours')
  useEffect(() => {
    document.documentElement.classList.toggle('after-hours', dark)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#17191e' : '#faf8f2')
    localStorage.setItem('tell-theme', dark ? 'after-hours' : 'day')
  }, [dark])
  return [dark, () => setDark((d) => !d)]
}
