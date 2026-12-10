export {}

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void
    $zoho?: {
      salesiq?: {
        ready?: () => void
        floatbutton?: {
          visible: (estado: 'show' | 'hide' | number) => void
        }
        visitor?: {
          name: (nombre: string) => void
          email: (email: string) => void
          info: (datos: Record<string, string>) => void
          customaction: (accion: string) => void
        }
      }
    }
  }
}
