// Todas las columnas de profiles menos las credenciales de Mercado Pago (viven en
// profesional_mp_credenciales). No usar select('*') sobre profiles: el resultado
// puede llegar al navegador. Una columna nueva se agrega acá.
// El tipo '*' es para que supabase-js siga infiriendo la fila completa.
export const COLUMNAS_PROFILE = [
  'id', 'email', 'nombre', 'apellido', 'matricula', 'especialidad', 'telefono', 'created_at',
  'updated_at', 'plan', 'estado_cuenta', 'trial_inicio', 'trial_fin', 'suscripcion_inicio',
  'suscripcion_fin', 'mp_subscription_id', 'plan_elegido_registro', 'mp_preapproval_id',
  'agenda_hora_inicio', 'agenda_hora_fin', 'domicilio', 'firma_url', 'firma_sello_url',
  'cobrar_inasistencias', 'email_bloqueada_enviado', 'avatar_url', 'direccion', 'provincia',
  'localidad', 'pais', 'mp_user_id', 'mp_email', 'mp_nombre', 'cobros_ventana_horas',
  'cobros_cancelacion_horas', 'cobros_precio_sesion', 'cobros_moneda', 'cobros_mensaje_paciente',
  'mp_public_key', 'booking_slug', 'booking_bio', 'booking_duracion_sesion',
  'booking_duracion_entrevista', 'booking_tiempo_entre', 'booking_anticipacion_minutos',
  'booking_modalidades', 'booking_precio_sesion', 'booking_precio_entrevista', 'booking_moneda',
  'booking_activo', 'booking_requiere_pago', 'feriados_nacionales', 'feriados_provinciales',
  'feriados_trabajar_si_confirmado', 'terminologia', 'horarios_por_dia', 'onboarding_completed',
  'onboarding_skipped', 'matricula_tipo', 'matricula_provincia', 'dni', 'tipo_documento', 'sexo',
  'consultorio_calle', 'consultorio_numero', 'consultorio_piso', 'consultorio_depto',
  'consultorio_localidad', 'consultorio_provincia', 'refeps', 'fecha_nacimiento',
  'domicilio_consultorio', 'localidad_consultorio', 'provincia_consultorio',
  'fecha_nacimiento_profesional', 'codigo_descuento_id', 'codigo_aplicado_fecha',
  'onboarding_max_step_reached', 'email_inactividad_enviado_at', 'meta_cr_enviado', 'tipo_cuenta',
  'transferencia_banco', 'transferencia_alias', 'transferencia_titular', 'instagram_url',
  'facebook_url', 'x_url', 'tiktok_url', 'linkedin_url', 'titulo_credencial_adicional',
  'es_cuenta_prueba', 'booking_sesion_visible', 'booking_entrevista_visible', 'baja_solicitada_en',
  'eliminacion_programada_en', 'aviso_deuda_timing', 'recordatorio_turno_activo',
  'antropometria_certificacion', 'antropometria_activa', 'cuit', 'condicion_iva', 'razon_social',
  'facturacion_aviso_enviado_at', 'booking_requiere_dni', 'booking_requiere_fecha_nacimiento',
  'refeps_estado', 'refeps_verificado_at', 'codigo_plan_id', 'codigo_plan_canjeado_at',
  'limite_pacientes_override',
].join(', ') as '*'
