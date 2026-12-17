import { useMemo } from 'react'
import { useTheme } from '../context/ThemeContext.jsx'
import { normalizeLanguage, translate } from './translations'

export function useTranslation() {
  const { preferences } = useTheme()
  const lang = normalizeLanguage(preferences?.language)

  const t = useMemo(() => {
    const fn = (key, vars) => translate(lang, key, vars)
    fn.lang = lang
    return fn
  }, [lang])

  return { t, lang }
}

export default useTranslation
