import { useEffect } from 'react'

/**
 * Generic animated modal shell: fading backdrop + popping panel.
 * Usage:
 *   <AnimatedModal onClose={close}>
 *     <div className="card ...">...</div>
 *   </AnimatedModal>
 */
export default function AnimatedModal({ children, onClose, labelledBy }) {
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])

  return (
    <div
      className="modal-backdrop fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md overflow-y-auto"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="modal-panel w-full max-w-sm max-h-[90vh] overflow-y-auto my-auto"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={labelledBy}
      >
        {children}
      </div>
    </div>
  )
}
