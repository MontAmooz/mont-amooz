"use client"

import { useEffect, useRef } from "react"
import { useToast } from "@/hooks/use-toast"
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast"

export function Toaster() {
  const { toasts } = useToast()
  const viewportRef = useRef<HTMLOListElement>(null)
  const newestId = toasts[0]?.id

  // Radix Toast leaves its viewport pause flag set if the previous toast was
  // dismissed while hovered. Clear it so the next toast's auto-dismiss timer
  // (and progress bar) starts normally.
  useEffect(() => {
    if (!newestId) return
    // Let Radix finish mounting the toast and attaching its viewport listeners.
    const timer = window.setTimeout(() => {
      viewportRef.current?.parentElement?.dispatchEvent(new Event("pointerleave"))
    }, 0)
    return () => window.clearTimeout(timer)
  }, [newestId])

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, ...props }) {
        return (
          <Toast
            key={id}
            {...props}
            role={props.variant === "destructive" ? "alert" : "status"}
            aria-live={props.variant === "destructive" ? "assertive" : "polite"}
          >
            <div className="grid gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && (
                <ToastDescription>{description}</ToastDescription>
              )}
            </div>
            {action}
            <ToastClose />
          </Toast>
        )
      })}
      <ToastViewport ref={viewportRef} />
    </ToastProvider>
  )
}