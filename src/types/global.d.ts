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
      }
    }
  }
}
