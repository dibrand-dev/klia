// Corre con: npx tsx --test
// Verifica el contador de slides apilados y el enganche con $zoho.salesiq.ready
// sin un navegador real — mockea window.$zoho directo.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ocultarBurbujaChat, mostrarBurbujaChat, resetParaTests } from './zoho-salesiq'

type FloatButton = { visible: (estado: 'show' | 'hide' | number) => void }

function montarWindowFalso(conFloatbuttonDesdeElInicio: boolean) {
  resetParaTests()
  const llamadas: Array<'show' | 'hide' | number> = []
  const floatbutton: FloatButton = { visible: (estado) => llamadas.push(estado) }

  const w: { $zoho?: { salesiq?: { ready?: () => void; floatbutton?: FloatButton } } } = {
    $zoho: conFloatbuttonDesdeElInicio
      ? { salesiq: { floatbutton } }
      : { salesiq: { ready: function () {} } }, // mismo stub que pone layout.tsx antes de cargar el script real
  }
  // @ts-expect-error — mock global para el test, no hace falta el Window completo
  globalThis.window = w
  return {
    llamadas,
    habilitarFloatbutton: () => { w.$zoho!.salesiq!.floatbutton = floatbutton },
    dispararReady: () => w.$zoho!.salesiq!.ready?.(),
  }
}

test('widget ya cargado: oculta al abrir, muestra al cerrar', () => {
  const { llamadas } = montarWindowFalso(true)

  ocultarBurbujaChat()
  assert.deepEqual(llamadas, ['hide'])

  mostrarBurbujaChat()
  assert.deepEqual(llamadas, ['hide', 'show'])
})

test('slides apilados: la burbuja no vuelve hasta cerrar todos', () => {
  const { llamadas } = montarWindowFalso(true)

  ocultarBurbujaChat() // abre slide A
  ocultarBurbujaChat() // abre slide B (apilado)
  assert.deepEqual(llamadas, ['hide', 'hide'])

  mostrarBurbujaChat() // cierra B — A sigue abierto: reafirma "hide" (idempotente), nunca "show"
  assert.deepEqual(llamadas, ['hide', 'hide', 'hide'])

  mostrarBurbujaChat() // cierra A — ya no queda ninguno, recién ahora muestra
  assert.deepEqual(llamadas, ['hide', 'hide', 'hide', 'show'])
})

test('contador nunca baja de 0 (cleanup de más, ej. doble unmount)', () => {
  const { llamadas } = montarWindowFalso(true)

  mostrarBurbujaChat() // sin ningún ocultar previo — no debe romper ni llamar visible() de más
  assert.deepEqual(llamadas, ['show'])

  ocultarBurbujaChat()
  mostrarBurbujaChat()
  mostrarBurbujaChat() // de más otra vez
  assert.deepEqual(llamadas, ['show', 'hide', 'show', 'show'])
})

test('widget todavía no cargó: no lanza, y aplica el estado correcto cuando ready se dispara', () => {
  const { llamadas, habilitarFloatbutton, dispararReady } = montarWindowFalso(false)

  // Sin floatbutton todavía — no debe lanzar ni registrar llamadas.
  assert.doesNotThrow(() => ocultarBurbujaChat())
  assert.deepEqual(llamadas, [])

  // Se cierra el slide ANTES de que el widget termine de cargar — el
  // contador debe reflejar el estado real (0) para cuando sí cargue.
  mostrarBurbujaChat()
  assert.deepEqual(llamadas, [])

  // El script de Zoho termina de cargar recién ahora y dispara ready().
  habilitarFloatbutton()
  dispararReady()
  assert.deepEqual(llamadas, ['show']) // contador en 0 → muestra, no un valor viejo
})

test('nunca pisa un ready previo ya puesto por otra cosa', () => {
  const { llamadas, habilitarFloatbutton, dispararReady } = montarWindowFalso(false)
  let readyPrevioLlamado = false
  window.$zoho!.salesiq!.ready = () => { readyPrevioLlamado = true }

  ocultarBurbujaChat()

  habilitarFloatbutton()
  dispararReady()

  assert.equal(readyPrevioLlamado, true)
  assert.deepEqual(llamadas, ['hide'])
})
