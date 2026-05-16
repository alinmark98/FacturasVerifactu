import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Icon } from './Icon'

const STORAGE_KEY = 'cookies_consent'

export default function CookieBanner() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!localStorage.getItem(STORAGE_KEY)) setVisible(true)
  }, [])

  const accept = () => {
    localStorage.setItem(STORAGE_KEY, String(Date.now()))
    setVisible(false)
  }

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-2rem)] max-w-2xl"
        >
          <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl shadow-2xl px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <div className="flex items-start gap-3 flex-1 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-primary/8 flex items-center justify-center flex-shrink-0 mt-0.5">
                <Icon name="cookie" size={17} className="text-primary" />
              </div>
              <p className="text-[13px] text-on-surface-variant leading-relaxed">
                Utilizamos únicamente <strong className="text-on-surface font-semibold">cookies técnicas esenciales</strong> para
                mantener tu sesión. No hay cookies de seguimiento ni publicidad.{' '}
                <Link
                  to="/cookies"
                  className="text-primary font-semibold hover:underline whitespace-nowrap"
                >
                  Política de cookies
                </Link>
              </p>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0 self-end sm:self-auto">
              <button
                onClick={accept}
                className="bg-primary text-white text-[13px] font-semibold px-5 py-2 rounded-full hover:brightness-110 active:scale-95 transition-all"
              >
                Entendido
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
