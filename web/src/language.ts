import { createContext, useContext } from 'react'

export type Translate = (english: string, hindi: string) => string
export const Language = createContext<{ hi: boolean; t: Translate; toggle: () => void }>({
  hi: false, t: en => en, toggle: () => {}
})
export const useLanguage = () => useContext(Language)
