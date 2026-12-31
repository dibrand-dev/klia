export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          email: string
          nombre: string
          apellido: string
          dni: string | null
          matricula: string | null
          matricula_tipo: string | null
          matricula_provincia: string | null
          especialidad: string | null
          titulo_credencial_adicional: string | null
          telefono: string | null
          domicilio: string | null
          direccion: string | null
          provincia: string | null
          localidad: string | null
          pais: string | null
          firma_url: string | null
          firma_sello_url: string | null
          avatar_url: string | null
          sexo: string | null
          fecha_nacimiento_profesional: string | null
          refeps: string | null
          refeps_estado: string | null
          refeps_verificado_at: string | null
          domicilio_consultorio: string | null
          localidad_consultorio: string | null
          provincia_consultorio: string | null
          codigo_descuento_id: string | null
          codigo_aplicado_fecha: string | null
          limite_pacientes_override: number | null
          plan: 'esencial' | 'profesional' | 'premium' | 'bonificado' | 'gratis'
          estado_cuenta: 'trial' | 'activa' | 'bloqueada' | 'cancelada'
          trial_inicio: string
          trial_fin: string
          suscripcion_inicio: string | null
          suscripcion_fin: string | null
          mp_subscription_id: string | null
          plan_elegido_registro: string | null
          agenda_hora_inicio: number // numeric(4,2) en DB — soporta cuartos de hora (8.25, 8.5, 8.75)
          agenda_hora_fin: number   // numeric(4,2) en DB — soporta cuartos de hora
          cobrar_inasistencias: boolean
          email_bloqueada_enviado: boolean
          email_inactividad_enviado_at: string | null
          meta_conversion_enviada: boolean
          booking_slug: string | null
          booking_bio: string | null
          booking_duracion_sesion: number
          booking_duracion_entrevista: number
          booking_tiempo_entre: number
          booking_anticipacion_minutos: number
          booking_modalidades: string[]
          booking_precio_sesion: number | null
          booking_precio_entrevista: number | null
          booking_moneda: string
          booking_activo: boolean
          booking_requiere_pago: boolean
          booking_requiere_dni: boolean
          booking_requiere_fecha_nacimiento: boolean
          feriados_nacionales: boolean
          feriados_provinciales: boolean
          feriados_trabajar_si_confirmado: boolean
          terminologia: 'sesion' | 'consulta' | null
          horarios_por_dia: Record<string, { activo: boolean; inicio: number; fin: number }> | null
          onboarding_completed: boolean
          onboarding_skipped: boolean
          onboarding_max_step_reached: number
          aviso_deuda_timing: 'nunca' | '24h' | '48h' | '72h' | '7dias' | 'fin_mes'
          recordatorio_turno_activo: boolean
          tipo_cuenta: string | null
          transferencia_banco: string | null
          transferencia_alias: string | null
          transferencia_titular: string | null
          instagram_url: string | null
          facebook_url: string | null
          x_url: string | null
          tiktok_url: string | null
          linkedin_url: string | null
          created_at: string
          updated_at: string
          antropometria_certificacion: string | null
          antropometria_activa: boolean | null
          cuit: string | null
          condicion_iva: string | null
          razon_social: string | null
          facturacion_aviso_enviado_at: string | null
        }
        Insert: {
          id: string
          email: string
          nombre: string
          apellido: string
          dni?: string | null
          matricula?: string | null
          matricula_tipo?: string | null
          matricula_provincia?: string | null
          especialidad?: string | null
          titulo_credencial_adicional?: string | null
          telefono?: string | null
          direccion?: string | null
          provincia?: string | null
          localidad?: string | null
          pais?: string | null
          avatar_url?: string | null
          sexo?: string | null
          fecha_nacimiento_profesional?: string | null
          refeps?: string | null
          refeps_estado?: string | null
          refeps_verificado_at?: string | null
          domicilio_consultorio?: string | null
          localidad_consultorio?: string | null
          provincia_consultorio?: string | null
          codigo_descuento_id?: string | null
          codigo_aplicado_fecha?: string | null
          limite_pacientes_override?: number | null
          plan?: 'esencial' | 'profesional' | 'premium' | 'bonificado' | 'gratis'
          estado_cuenta?: 'trial' | 'activa' | 'bloqueada' | 'cancelada'
          trial_inicio?: string
          trial_fin?: string
          suscripcion_inicio?: string | null
          suscripcion_fin?: string | null
          mp_subscription_id?: string | null
          plan_elegido_registro?: string | null
          agenda_hora_inicio?: number
          agenda_hora_fin?: number
          cobrar_inasistencias?: boolean
          email_bloqueada_enviado?: boolean
          email_inactividad_enviado_at?: string | null
          meta_conversion_enviada?: boolean
          booking_slug?: string | null
          booking_bio?: string | null
          booking_duracion_sesion?: number
          booking_duracion_entrevista?: number
          booking_tiempo_entre?: number
          booking_anticipacion_minutos?: number
          booking_modalidades?: string[]
          booking_precio_sesion?: number | null
          booking_precio_entrevista?: number | null
          booking_moneda?: string
          booking_activo?: boolean
          booking_requiere_pago?: boolean
          booking_requiere_dni?: boolean
          booking_requiere_fecha_nacimiento?: boolean
          feriados_nacionales?: boolean
          feriados_provinciales?: boolean
          feriados_trabajar_si_confirmado?: boolean
          terminologia?: 'sesion' | 'consulta' | null
          horarios_por_dia?: Record<string, { activo: boolean; inicio: number; fin: number }> | null
          onboarding_completed?: boolean
          onboarding_skipped?: boolean
          onboarding_max_step_reached?: number
          aviso_deuda_timing?: 'nunca' | '24h' | '48h' | '72h' | '7dias' | 'fin_mes'
          recordatorio_turno_activo?: boolean
          tipo_cuenta?: string | null
          transferencia_banco?: string | null
          transferencia_alias?: string | null
          transferencia_titular?: string | null
          instagram_url?: string | null
          facebook_url?: string | null
          x_url?: string | null
          tiktok_url?: string | null
          linkedin_url?: string | null
          created_at?: string
          updated_at?: string
          antropometria_certificacion?: string | null
          antropometria_activa?: boolean | null
          cuit?: string | null
          condicion_iva?: string | null
          razon_social?: string | null
          facturacion_aviso_enviado_at?: string | null
        }
        Update: {
          id?: string
          email?: string
          nombre?: string
          apellido?: string
          dni?: string | null
          matricula?: string | null
          matricula_tipo?: string | null
          matricula_provincia?: string | null
          especialidad?: string | null
          titulo_credencial_adicional?: string | null
          telefono?: string | null
          direccion?: string | null
          provincia?: string | null
          localidad?: string | null
          pais?: string | null
          avatar_url?: string | null
          sexo?: string | null
          fecha_nacimiento_profesional?: string | null
          refeps?: string | null
          refeps_estado?: string | null
          refeps_verificado_at?: string | null
          domicilio_consultorio?: string | null
          localidad_consultorio?: string | null
          provincia_consultorio?: string | null
          codigo_descuento_id?: string | null
          codigo_aplicado_fecha?: string | null
          limite_pacientes_override?: number | null
          plan?: 'esencial' | 'profesional' | 'premium' | 'bonificado' | 'gratis'
          estado_cuenta?: 'trial' | 'activa' | 'bloqueada' | 'cancelada'
          trial_inicio?: string
          trial_fin?: string
          suscripcion_inicio?: string | null
          suscripcion_fin?: string | null
          mp_subscription_id?: string | null
          plan_elegido_registro?: string | null
          agenda_hora_inicio?: number
          agenda_hora_fin?: number
          cobrar_inasistencias?: boolean
          email_bloqueada_enviado?: boolean
          email_inactividad_enviado_at?: string | null
          meta_conversion_enviada?: boolean
          booking_slug?: string | null
          booking_bio?: string | null
          booking_duracion_sesion?: number
          booking_duracion_entrevista?: number
          booking_tiempo_entre?: number
          booking_anticipacion_minutos?: number
          booking_modalidades?: string[]
          booking_precio_sesion?: number | null
          booking_precio_entrevista?: number | null
          booking_moneda?: string
          booking_activo?: boolean
          booking_requiere_pago?: boolean
          booking_requiere_dni?: boolean
          booking_requiere_fecha_nacimiento?: boolean
          feriados_nacionales?: boolean
          feriados_provinciales?: boolean
          feriados_trabajar_si_confirmado?: boolean
          terminologia?: 'sesion' | 'consulta' | null
          horarios_por_dia?: Record<string, { activo: boolean; inicio: number; fin: number }> | null
          onboarding_completed?: boolean
          onboarding_skipped?: boolean
          onboarding_max_step_reached?: number
          aviso_deuda_timing?: 'nunca' | '24h' | '48h' | '72h' | '7dias' | 'fin_mes'
          recordatorio_turno_activo?: boolean
          tipo_cuenta?: string | null
          transferencia_banco?: string | null
          transferencia_alias?: string | null
          transferencia_titular?: string | null
          instagram_url?: string | null
          facebook_url?: string | null
          x_url?: string | null
          tiktok_url?: string | null
          linkedin_url?: string | null
          created_at?: string
          updated_at?: string
          antropometria_certificacion?: string | null
          antropometria_activa?: boolean | null
          cuit?: string | null
          condicion_iva?: string | null
          razon_social?: string | null
          facturacion_aviso_enviado_at?: string | null
        }
        Relationships: []
      }
      sucursales: {
        Row: {
          id: string
          terapeuta_id: string
          nombre: string
          direccion: string | null
          es_online: boolean
          activo: boolean
          orden: number
          color: string
          created_at: string
        }
        Insert: {
          id?: string
          terapeuta_id: string
          nombre: string
          direccion?: string | null
          es_online?: boolean
          activo?: boolean
          orden?: number
          color: string
          created_at?: string
        }
        Update: {
          id?: string
          terapeuta_id?: string
          nombre?: string
          direccion?: string | null
          es_online?: boolean
          activo?: boolean
          orden?: number
          color?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'sucursales_terapeuta_id_fkey'
            columns: ['terapeuta_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      horarios_sucursal: {
        Row: {
          id: string
          sucursal_id: string
          terapeuta_id: string
          dia_semana: number
          hora_inicio: string
          hora_fin: string
          created_at: string
        }
        Insert: {
          id?: string
          sucursal_id: string
          terapeuta_id: string
          dia_semana: number
          hora_inicio: string
          hora_fin: string
          created_at?: string
        }
        Update: {
          id?: string
          sucursal_id?: string
          terapeuta_id?: string
          dia_semana?: number
          hora_inicio?: string
          hora_fin?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'horarios_sucursal_sucursal_id_fkey'
            columns: ['sucursal_id']
            isOneToOne: false
            referencedRelation: 'sucursales'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'horarios_sucursal_terapeuta_id_fkey'
            columns: ['terapeuta_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      tipos_turno: {
        Row: {
          id: string
          terapeuta_id: string
          nombre: string
          descripcion: string | null
          duracion_min: number
          precio: number | null
          moneda: string
          activo: boolean
          visible_en_booking: boolean
          orden: number
          color: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          terapeuta_id: string
          nombre: string
          descripcion?: string | null
          duracion_min: number
          precio?: number | null
          moneda?: string
          activo?: boolean
          visible_en_booking?: boolean
          orden?: number
          color?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          terapeuta_id?: string
          nombre?: string
          descripcion?: string | null
          duracion_min?: number
          precio?: number | null
          moneda?: string
          activo?: boolean
          visible_en_booking?: boolean
          orden?: number
          color?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'tipos_turno_terapeuta_id_fkey'
            columns: ['terapeuta_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      tipos_turno_sucursales: {
        Row: {
          tipo_turno_id: string
          sucursal_id: string
          created_at: string
        }
        Insert: {
          tipo_turno_id: string
          sucursal_id: string
          created_at?: string
        }
        Update: {
          tipo_turno_id?: string
          sucursal_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'tipos_turno_sucursales_tipo_turno_id_fkey'
            columns: ['tipo_turno_id']
            isOneToOne: false
            referencedRelation: 'tipos_turno'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'tipos_turno_sucursales_sucursal_id_fkey'
            columns: ['sucursal_id']
            isOneToOne: false
            referencedRelation: 'sucursales'
            referencedColumns: ['id']
          },
        ]
      }
      paciente_accesos: {
        Row: {
          id: string
          paciente_id: string
          terapeuta_id: string
          auth_user_id: string | null
          email: string
          estado: 'invitado' | 'activo' | 'revocado'
          registro_habilitado: boolean
          invitado_at: string
          activado_at: string | null
          consentimiento_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          paciente_id: string
          terapeuta_id: string
          auth_user_id?: string | null
          email: string
          estado?: 'invitado' | 'activo' | 'revocado'
          registro_habilitado?: boolean
          invitado_at?: string
          activado_at?: string | null
          consentimiento_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          paciente_id?: string
          terapeuta_id?: string
          auth_user_id?: string | null
          email?: string
          estado?: 'invitado' | 'activo' | 'revocado'
          registro_habilitado?: boolean
          invitado_at?: string
          activado_at?: string | null
          consentimiento_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'paciente_accesos_paciente_id_fkey'
            columns: ['paciente_id']
            isOneToOne: true
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'paciente_accesos_terapeuta_id_fkey'
            columns: ['terapeuta_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      portal_registros: {
        Row: {
          id: string
          paciente_id: string
          terapeuta_id: string
          plan_comida_id: string | null
          tipo_comida: string
          fecha_local: string
          registrado_at: string
          foto_path: string | null
          foto_thumb_path: string | null
          foto_bytes: number | null
          foto_vencida: boolean
          comentario: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          paciente_id: string
          terapeuta_id: string
          plan_comida_id?: string | null
          tipo_comida: string
          fecha_local: string
          registrado_at?: string
          foto_path?: string | null
          foto_thumb_path?: string | null
          foto_bytes?: number | null
          foto_vencida?: boolean
          comentario?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          paciente_id?: string
          terapeuta_id?: string
          plan_comida_id?: string | null
          tipo_comida?: string
          fecha_local?: string
          registrado_at?: string
          foto_path?: string | null
          foto_thumb_path?: string | null
          foto_bytes?: number | null
          foto_vencida?: boolean
          comentario?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'portal_registros_paciente_id_fkey'
            columns: ['paciente_id']
            isOneToOne: false
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'portal_registros_plan_comida_id_fkey'
            columns: ['plan_comida_id']
            isOneToOne: false
            referencedRelation: 'plan_comidas'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'portal_registros_terapeuta_id_fkey'
            columns: ['terapeuta_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      portal_retencion_plan: {
        Row: {
          plan: string
          retencion_dias: number
        }
        Insert: {
          plan: string
          retencion_dias: number
        }
        Update: {
          plan?: string
          retencion_dias?: number
        }
        Relationships: []
      }
      pacientes: {
        Row: {
          id: string
          terapeuta_id: string
          nombre: string
          apellido: string
          dni: string | null
          fecha_nacimiento: string | null
          telefono: string | null
          email: string | null
          obra_social: string | null
          numero_afiliado: string | null
          notas: string | null
          activo: boolean
          genero: string | null
          nacionalidad: string | null
          estado_civil: string | null
          domicilio: string | null
          ocupacion: string | null
          contacto_emergencia_nombre: string | null
          contacto_emergencia_telefono: string | null
          plan_obra_social: string | null
          numero_autorizacion: string | null
          modalidad_tratamiento: string | null
          frecuencia_sesiones: string | null
          honorarios: number | null
          motivo_consulta: string | null
          codigo_diagnostico: string | null
          gravedad_estimada: string | null
          fecha_inicio_tratamiento: string | null
          os_nombre_libre: string | null
          os_plan_libre: string | null
          os_pendiente_validacion: boolean
          os_config_id: string | null
          autorizacion_vigencia_desde: string | null
          autorizacion_vigencia_hasta: string | null
          firma_paciente_url: string | null
          moneda_preferida: string
          cobrar_inasistencias: boolean | null
          avatar_path: string | null
          avatar_updated_at: string | null
          avatar_origen: 'profesional' | 'paciente' | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          terapeuta_id: string
          nombre: string
          apellido: string
          dni?: string | null
          fecha_nacimiento?: string | null
          telefono?: string | null
          email?: string | null
          obra_social?: string | null
          numero_afiliado?: string | null
          notas?: string | null
          activo?: boolean
          genero?: string | null
          nacionalidad?: string | null
          estado_civil?: string | null
          domicilio?: string | null
          ocupacion?: string | null
          contacto_emergencia_nombre?: string | null
          contacto_emergencia_telefono?: string | null
          plan_obra_social?: string | null
          numero_autorizacion?: string | null
          modalidad_tratamiento?: string | null
          frecuencia_sesiones?: string | null
          honorarios?: number | null
          motivo_consulta?: string | null
          codigo_diagnostico?: string | null
          gravedad_estimada?: string | null
          fecha_inicio_tratamiento?: string | null
          os_nombre_libre?: string | null
          os_plan_libre?: string | null
          os_pendiente_validacion?: boolean
          os_config_id?: string | null
          autorizacion_vigencia_desde?: string | null
          autorizacion_vigencia_hasta?: string | null
          moneda_preferida?: string
          cobrar_inasistencias?: boolean | null
          avatar_path?: string | null
          avatar_updated_at?: string | null
          avatar_origen?: 'profesional' | 'paciente' | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          terapeuta_id?: string
          nombre?: string
          apellido?: string
          dni?: string | null
          fecha_nacimiento?: string | null
          telefono?: string | null
          email?: string | null
          obra_social?: string | null
          numero_afiliado?: string | null
          notas?: string | null
          activo?: boolean
          genero?: string | null
          nacionalidad?: string | null
          estado_civil?: string | null
          domicilio?: string | null
          ocupacion?: string | null
          contacto_emergencia_nombre?: string | null
          contacto_emergencia_telefono?: string | null
          plan_obra_social?: string | null
          numero_autorizacion?: string | null
          modalidad_tratamiento?: string | null
          frecuencia_sesiones?: string | null
          honorarios?: number | null
          motivo_consulta?: string | null
          codigo_diagnostico?: string | null
          gravedad_estimada?: string | null
          fecha_inicio_tratamiento?: string | null
          os_nombre_libre?: string | null
          os_plan_libre?: string | null
          os_pendiente_validacion?: boolean
          os_config_id?: string | null
          autorizacion_vigencia_desde?: string | null
          autorizacion_vigencia_hasta?: string | null
          moneda_preferida?: string
          cobrar_inasistencias?: boolean | null
          avatar_path?: string | null
          avatar_updated_at?: string | null
          avatar_origen?: 'profesional' | 'paciente' | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'pacientes_terapeuta_id_fkey'
            columns: ['terapeuta_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      turnos: {
        Row: {
          id: string
          terapeuta_id: string
          paciente_id: string
          fecha_hora: string
          duracion_min: number
          modalidad: 'presencial' | 'videollamada' | 'telefonica'
          estado: 'pendiente' | 'confirmado' | 'cancelado' | 'realizado' | 'no_asistio'
          monto: number | null
          moneda: string
          notas: string | null
          tipo_turno: string
          pagado: boolean
          motivo_cancelacion: string | null
          recordatorio_enviado: boolean
          aviso_deuda_enviado: boolean
          serie_recurrente_id: string | null
          google_event_id: string | null
          meet_link: string | null
          ai_summary: string | null
          estado_atencion: 'en_espera' | 'en_consultorio' | 'atendido' | 'ausente' | null
          estado_pago: 'pendiente' | 'pagado' | 'pago_parcial' | 'bonificado' | null
          monto_pagado: number | null
          es_sobreturno: boolean
          sucursal_id: string | null
          tipo_turno_id: string | null
          vence_en: string | null
          token_accion: string
          cancelado_por: string | null
          cancelado_at: string | null
          confirmado_por_paciente_at: string | null
          cancelacion_tardia: boolean | null
          llegada_at: string | null
          inicio_real_at: string | null
          fin_real_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          terapeuta_id: string
          paciente_id: string
          fecha_hora: string
          duracion_min?: number
          modalidad?: 'presencial' | 'videollamada' | 'telefonica'
          estado?: 'pendiente' | 'confirmado' | 'cancelado' | 'realizado' | 'no_asistio'
          monto?: number | null
          moneda?: string
          notas?: string | null
          tipo_turno?: string
          pagado?: boolean
          motivo_cancelacion?: string | null
          recordatorio_enviado?: boolean
          aviso_deuda_enviado?: boolean
          serie_recurrente_id?: string | null
          google_event_id?: string | null
          meet_link?: string | null
          ai_summary?: string | null
          estado_atencion?: 'en_espera' | 'en_consultorio' | 'atendido' | 'ausente' | null
          estado_pago?: 'pendiente' | 'pagado' | 'pago_parcial' | 'bonificado' | null
          monto_pagado?: number | null
          es_sobreturno?: boolean
          sucursal_id?: string | null
          tipo_turno_id?: string | null
          vence_en?: string | null
          token_accion?: string
          cancelado_por?: string | null
          cancelado_at?: string | null
          confirmado_por_paciente_at?: string | null
          cancelacion_tardia?: boolean | null
          llegada_at?: string | null
          inicio_real_at?: string | null
          fin_real_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          terapeuta_id?: string
          paciente_id?: string
          fecha_hora?: string
          duracion_min?: number
          modalidad?: 'presencial' | 'videollamada' | 'telefonica'
          estado?: 'pendiente' | 'confirmado' | 'cancelado' | 'realizado' | 'no_asistio'
          monto?: number | null
          moneda?: string
          notas?: string | null
          tipo_turno?: string
          ai_summary?: string | null
          estado_atencion?: 'en_espera' | 'en_consultorio' | 'atendido' | 'ausente' | null
          estado_pago?: 'pendiente' | 'pagado' | 'pago_parcial' | 'bonificado' | null
          monto_pagado?: number | null
          es_sobreturno?: boolean
          sucursal_id?: string | null
          tipo_turno_id?: string | null
          pagado?: boolean
          motivo_cancelacion?: string | null
          recordatorio_enviado?: boolean
          aviso_deuda_enviado?: boolean
          serie_recurrente_id?: string | null
          google_event_id?: string | null
          meet_link?: string | null
          vence_en?: string | null
          token_accion?: string
          cancelado_por?: string | null
          cancelado_at?: string | null
          confirmado_por_paciente_at?: string | null
          cancelacion_tardia?: boolean | null
          llegada_at?: string | null
          inicio_real_at?: string | null
          fin_real_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'turnos_paciente_id_fkey'
            columns: ['paciente_id']
            isOneToOne: false
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'turnos_terapeuta_id_fkey'
            columns: ['terapeuta_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'turnos_sucursal_id_fkey'
            columns: ['sucursal_id']
            isOneToOne: false
            referencedRelation: 'sucursales'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'turnos_tipo_turno_id_fkey'
            columns: ['tipo_turno_id']
            isOneToOne: false
            referencedRelation: 'tipos_turno'
            referencedColumns: ['id']
          },
        ]
      }
      cobros: {
        Row: {
          id: string
          turno_id: string | null
          terapeuta_id: string
          paciente_id: string
          monto_cobrado: number
          moneda: string
          medio_pago: 'efectivo' | 'transferencia' | 'mercado_pago' | null
          fecha_cobro: string
          notas: string | null
          created_at: string
        }
        Insert: {
          id?: string
          turno_id?: string | null
          terapeuta_id: string
          paciente_id: string
          monto_cobrado: number
          moneda?: string
          medio_pago?: 'efectivo' | 'transferencia' | 'mercado_pago' | null
          fecha_cobro?: string
          notas?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          monto_cobrado?: number
          moneda?: string
          medio_pago?: 'efectivo' | 'transferencia' | 'mercado_pago'
          fecha_cobro?: string
          notas?: string | null
        }
        Relationships: []
      }
      notas_clinicas: {
        Row: {
          id: string
          terapeuta_id: string
          paciente_id: string
          turno_id: string | null
          fecha: string
          contenido: string
          borrador: boolean
          hora_nota: string | null
          datos_modulo_borrador: Record<string, unknown> | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          terapeuta_id: string
          paciente_id: string
          turno_id?: string | null
          fecha: string
          contenido: string
          borrador?: boolean
          hora_nota?: string | null
          datos_modulo_borrador?: Record<string, unknown> | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          terapeuta_id?: string
          paciente_id?: string
          turno_id?: string | null
          fecha?: string
          contenido?: string
          borrador?: boolean
          hora_nota?: string | null
          datos_modulo_borrador?: Record<string, unknown> | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'notas_clinicas_paciente_id_fkey'
            columns: ['paciente_id']
            isOneToOne: false
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'notas_clinicas_terapeuta_id_fkey'
            columns: ['terapeuta_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'notas_clinicas_turno_id_fkey'
            columns: ['turno_id']
            isOneToOne: false
            referencedRelation: 'turnos'
            referencedColumns: ['id']
          },
        ]
      }
      objetivos_terapeuticos: {
        Row: {
          id: string
          terapeuta_id: string
          paciente_id: string
          descripcion: string
          logrado: boolean
          created_at: string
        }
        Insert: {
          id?: string
          terapeuta_id: string
          paciente_id: string
          descripcion: string
          logrado?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          terapeuta_id?: string
          paciente_id?: string
          descripcion?: string
          logrado?: boolean
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'objetivos_terapeuticos_paciente_id_fkey'
            columns: ['paciente_id']
            isOneToOne: false
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
        ]
      }
      medicacion_paciente: {
        Row: {
          id: string
          terapeuta_id: string
          paciente_id: string
          farmaco: string
          dosis: string | null
          frecuencia: string | null
          prescriptor: string | null
          activo: boolean
          created_at: string
        }
        Insert: {
          id?: string
          terapeuta_id: string
          paciente_id: string
          farmaco: string
          dosis?: string | null
          frecuencia?: string | null
          prescriptor?: string | null
          activo?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          terapeuta_id?: string
          paciente_id?: string
          farmaco?: string
          dosis?: string | null
          frecuencia?: string | null
          prescriptor?: string | null
          activo?: boolean
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'medicacion_paciente_paciente_id_fkey'
            columns: ['paciente_id']
            isOneToOne: false
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
        ]
      }
      admin_users: {
        Row: {
          id: string
          email: string
          nombre: string
          apellido: string
          rol: 'total' | 'administrativo'
          activo: boolean
          created_at: string
          last_sign_in: string | null
        }
        Insert: {
          id?: string
          email: string
          nombre: string
          apellido: string
          rol: 'total' | 'administrativo'
          activo?: boolean
          created_at?: string
          last_sign_in?: string | null
        }
        Update: {
          id?: string
          email?: string
          nombre?: string
          apellido?: string
          rol?: 'total' | 'administrativo'
          activo?: boolean
          created_at?: string
          last_sign_in?: string | null
        }
        Relationships: []
      }
      turnos_recurrentes: {
        Row: {
          id: string
          terapeuta_id: string
          paciente_id: string
          dia_semana: number
          hora: string
          duracion_min: number
          modalidad: string
          monto: number | null
          fecha_inicio: string
          fecha_fin: string
          activo: boolean
          frecuencia: 'semanal' | 'quincenal' | 'mensual'
          semana_del_mes: number | null
          created_at: string
        }
        Insert: {
          id?: string
          terapeuta_id: string
          paciente_id: string
          dia_semana: number
          hora: string
          duracion_min?: number
          modalidad?: string
          monto?: number | null
          fecha_inicio: string
          fecha_fin: string
          activo?: boolean
          frecuencia?: 'semanal' | 'quincenal' | 'mensual'
          semana_del_mes?: number | null
          created_at?: string
        }
        Update: {
          id?: string
          terapeuta_id?: string
          paciente_id?: string
          dia_semana?: number
          hora?: string
          duracion_min?: number
          modalidad?: string
          monto?: number | null
          fecha_inicio?: string
          fecha_fin?: string
          activo?: boolean
          frecuencia?: 'semanal' | 'quincenal' | 'mensual'
          semana_del_mes?: number | null
          created_at?: string
        }
        Relationships: []
      }
      obras_sociales: {
        Row: {
          id: string
          nombre: string
          plan: string | null
          validada: boolean
          veces_ingresada: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          nombre: string
          plan?: string | null
          validada?: boolean
          veces_ingresada?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          nombre?: string
          plan?: string | null
          validada?: boolean
          veces_ingresada?: number
          updated_at?: string
        }
        Relationships: []
      }
      configuracion: {
        Row: {
          clave: string
          valor: string
          descripcion: string | null
          updated_at: string
        }
        Insert: {
          clave: string
          valor: string
          descripcion?: string | null
          updated_at?: string
        }
        Update: {
          clave?: string
          valor?: string
          descripcion?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      osde_profesionales: {
        Row: {
          profesional_id: string
          habilitado: boolean
          cuit: string
          prefijo: string
          duracion_min: number
          dias_publicacion: number
          created_at: string
          updated_at: string
        }
        Insert: {
          profesional_id: string
          habilitado?: boolean
          cuit: string
          prefijo: string
          duracion_min: number
          dias_publicacion?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          profesional_id?: string
          habilitado?: boolean
          cuit?: string
          prefijo?: string
          duracion_min?: number
          dias_publicacion?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      osde_sucursales: {
        Row: {
          sucursal_id: string
          profesional_id: string
          habilitado: boolean
          telefono: string | null
          email: string | null
          codigo_postal: string | null
          ciudad: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          sucursal_id: string
          profesional_id: string
          habilitado?: boolean
          telefono?: string | null
          email?: string | null
          codigo_postal?: string | null
          ciudad?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          sucursal_id?: string
          profesional_id?: string
          habilitado?: boolean
          telefono?: string | null
          email?: string | null
          codigo_postal?: string | null
          ciudad?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      osde_profesional_especialidades: {
        Row: {
          profesional_id: string
          codigo_osde: number
        }
        Insert: {
          profesional_id: string
          codigo_osde: number
        }
        Update: {
          profesional_id?: string
          codigo_osde?: number
        }
        Relationships: []
      }
      osde_especialidades: {
        Row: {
          codigo_osde: number
          nombre: string
          snomed_code: string | null
          activo: boolean
        }
        Insert: {
          codigo_osde: number
          nombre: string
          snomed_code?: string | null
          activo?: boolean
        }
        Update: {
          codigo_osde?: number
          nombre?: string
          snomed_code?: string | null
          activo?: boolean
        }
        Relationships: []
      }
      osde_refresh_tokens: {
        Row: {
          id: string
          token_hash: string
          usuario: string
          expires_at: string
          revoked_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          token_hash: string
          usuario: string
          expires_at: string
          revoked_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          token_hash?: string
          usuario?: string
          expires_at?: string
          revoked_at?: string | null
          created_at?: string
        }
        Relationships: []
      }
      planes: {
        Row: {
          id: string
          slug: string | null
          nombre: string
          descripcion: string | null
          precio_mensual: number
          precio_anual_mensual: number | null
          es_publico: boolean
          es_ilimitado: boolean
          activo: boolean
          created_at: string
        }
        Insert: {
          id?: string
          slug?: string | null
          nombre: string
          descripcion?: string | null
          precio_mensual?: number
          precio_anual_mensual?: number | null
          es_publico?: boolean
          es_ilimitado?: boolean
          activo?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          slug?: string | null
          nombre?: string
          descripcion?: string | null
          precio_mensual?: number
          precio_anual_mensual?: number | null
          es_publico?: boolean
          es_ilimitado?: boolean
          activo?: boolean
          created_at?: string
        }
        Relationships: []
      }
      registros_antropometricos: {
        Row: {
          id: string
          terapeuta_id: string
          paciente_id: string
          turno_id: string | null
          fecha: string
          peso: number | null
          altura: number | null
          cintura: number | null
          cadera: number | null
          pliegue_tricipital: number | null
          pliegue_subescapular: number | null
          pliegue_suprailiaco: number | null
          pliegue_abdominal: number | null
          perimetro_brazo: number | null
          perimetro_pierna: number | null
          porcentaje_grasa: number | null
          porcentaje_musculo: number | null
          notas: string | null
          created_at: string
          updated_at: string
          metodo_medicion: string
          perfil_medicion: string
          talla_sentado: number | null
          envergadura: number | null
          pliegue_biceps: number | null
          pliegue_cresta_iliaca: number | null
          pliegue_supraespinal: number | null
          pliegue_muslo: number | null
          pliegue_pantorrilla: number | null
          perimetro_brazo_contraido: number | null
          perimetro_muslo_medio: number | null
          diametro_humero: number | null
          diametro_biestiloideo: number | null
          diametro_femur: number | null
          metodo_otro: string | null
        }
        Insert: {
          id?: string
          terapeuta_id: string
          paciente_id: string
          turno_id?: string | null
          fecha: string
          peso?: number | null
          altura?: number | null
          cintura?: number | null
          cadera?: number | null
          pliegue_tricipital?: number | null
          pliegue_subescapular?: number | null
          pliegue_suprailiaco?: number | null
          pliegue_abdominal?: number | null
          perimetro_brazo?: number | null
          perimetro_pierna?: number | null
          porcentaje_grasa?: number | null
          porcentaje_musculo?: number | null
          notas?: string | null
          created_at?: string
          updated_at?: string
          metodo_medicion?: string
          perfil_medicion?: string
          talla_sentado?: number | null
          envergadura?: number | null
          pliegue_biceps?: number | null
          pliegue_cresta_iliaca?: number | null
          pliegue_supraespinal?: number | null
          pliegue_muslo?: number | null
          pliegue_pantorrilla?: number | null
          perimetro_brazo_contraido?: number | null
          perimetro_muslo_medio?: number | null
          diametro_humero?: number | null
          diametro_biestiloideo?: number | null
          diametro_femur?: number | null
          metodo_otro?: string | null
        }
        Update: {
          id?: string
          terapeuta_id?: string
          paciente_id?: string
          turno_id?: string | null
          fecha?: string
          peso?: number | null
          altura?: number | null
          cintura?: number | null
          cadera?: number | null
          pliegue_tricipital?: number | null
          pliegue_subescapular?: number | null
          pliegue_suprailiaco?: number | null
          pliegue_abdominal?: number | null
          perimetro_brazo?: number | null
          perimetro_pierna?: number | null
          porcentaje_grasa?: number | null
          porcentaje_musculo?: number | null
          notas?: string | null
          created_at?: string
          updated_at?: string
          metodo_medicion?: string
          perfil_medicion?: string
          talla_sentado?: number | null
          envergadura?: number | null
          pliegue_biceps?: number | null
          pliegue_cresta_iliaca?: number | null
          pliegue_supraespinal?: number | null
          pliegue_muslo?: number | null
          pliegue_pantorrilla?: number | null
          perimetro_brazo_contraido?: number | null
          perimetro_muslo_medio?: number | null
          diametro_humero?: number | null
          diametro_biestiloideo?: number | null
          diametro_femur?: number | null
          metodo_otro?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'registros_antropometricos_paciente_id_fkey'
            columns: ['paciente_id']
            isOneToOne: false
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
        ]
      }
      antropometria_compartidos: {
        Row: {
          id: string
          paciente_id: string
          terapeuta_id: string
          token: string
          creado_en: string
          vence_en: string | null
          revocado_en: string | null
          enviado_a: string | null
          enviado_en: string | null
        }
        Insert: {
          id?: string
          paciente_id: string
          terapeuta_id: string
          token: string
          creado_en?: string
          vence_en?: string | null
          revocado_en?: string | null
          enviado_a?: string | null
          enviado_en?: string | null
        }
        Update: {
          vence_en?: string | null
          revocado_en?: string | null
          enviado_a?: string | null
          enviado_en?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'antropometria_compartidos_paciente_id_fkey'
            columns: ['paciente_id']
            isOneToOne: false
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
        ]
      }
      antropometria_rangos: {
        Row: {
          id: string
          clave: string
          sexo: string | null
          desde: number | null
          hasta: number | null
          etiqueta: string
          orden: number
          creado_en: string
        }
        Insert: {
          id?: string
          clave: string
          sexo?: string | null
          desde?: number | null
          hasta?: number | null
          etiqueta: string
          orden?: number
          creado_en?: string
        }
        Update: {
          clave?: string
          sexo?: string | null
          desde?: number | null
          hasta?: number | null
          etiqueta?: string
          orden?: number
          creado_en?: string
        }
        Relationships: []
      }
      // Tabla creada en producción desde 2026-08-10 (migración SQL manual en el
      // dashboard de Supabase, fuera de este repo — mismo patrón que otras tablas
      // de este proyecto). Este stub es la representación TS de esa tabla real.
      colaboradores: {
        Row: {
          id: string
          profesional_id: string
          colaborador_id: string
          rol: string
          invitacion_aceptada: boolean
          activo: boolean
          ve_cobros: boolean
          invitado_en: string
          aceptado_en: string | null
          created_at: string
        }
        Insert: {
          id?: string
          profesional_id: string
          colaborador_id: string
          rol?: string
          invitacion_aceptada?: boolean
          activo?: boolean
          ve_cobros?: boolean
          invitado_en?: string
          aceptado_en?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          profesional_id?: string
          colaborador_id?: string
          rol?: string
          invitacion_aceptada?: boolean
          activo?: boolean
          ve_cobros?: boolean
          invitado_en?: string
          aceptado_en?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'colaboradores_profesional_id_fkey'
            columns: ['profesional_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      email_log: {
        Row: {
          id: string
          terapeuta_id: string
          tipo: 'trial_d7' | 'trial_d14' | 'trial_d3' | 'trial_d1' | 'bloqueada' | 'inactividad' | 'confirmacion_turno' | 'limite_pacientes'
          asunto: string
          brevo_message_id: string | null
          enviado_at: string
          opened_at: string | null
          paciente_id: string | null
          turno_id: string | null
          destinatario_email: string | null
        }
        Insert: {
          id?: string
          terapeuta_id: string
          tipo: 'trial_d7' | 'trial_d14' | 'trial_d3' | 'trial_d1' | 'bloqueada' | 'inactividad' | 'confirmacion_turno' | 'limite_pacientes'
          asunto: string
          brevo_message_id?: string | null
          enviado_at?: string
          opened_at?: string | null
          paciente_id?: string | null
          turno_id?: string | null
          destinatario_email?: string | null
        }
        Update: {
          id?: string
          terapeuta_id?: string
          tipo?: 'trial_d7' | 'trial_d14' | 'trial_d3' | 'trial_d1' | 'bloqueada' | 'inactividad' | 'confirmacion_turno' | 'limite_pacientes'
          asunto?: string
          brevo_message_id?: string | null
          enviado_at?: string
          opened_at?: string | null
          paciente_id?: string | null
          turno_id?: string | null
          destinatario_email?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'email_log_terapeuta_id_fkey'
            columns: ['terapeuta_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'email_log_paciente_id_fkey'
            columns: ['paciente_id']
            isOneToOne: false
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'email_log_turno_id_fkey'
            columns: ['turno_id']
            isOneToOne: false
            referencedRelation: 'turnos'
            referencedColumns: ['id']
          },
        ]
      }
      registros_pio: {
        Row: {
          id: string
          paciente_id: string
          terapeuta_id: string
          turno_id: string | null
          fecha: string
          pio_medida_od: number | null
          paquimetria_od: number | null
          pio_medida_oi: number | null
          paquimetria_oi: number | null
          created_at: string
        }
        Insert: {
          id?: string
          paciente_id: string
          terapeuta_id: string
          turno_id?: string | null
          fecha: string
          pio_medida_od?: number | null
          paquimetria_od?: number | null
          pio_medida_oi?: number | null
          paquimetria_oi?: number | null
          created_at?: string
        }
        Update: {
          id?: string
          paciente_id?: string
          terapeuta_id?: string
          turno_id?: string | null
          fecha?: string
          pio_medida_od?: number | null
          paquimetria_od?: number | null
          pio_medida_oi?: number | null
          paquimetria_oi?: number | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'registros_pio_paciente_id_fkey'
            columns: ['paciente_id']
            isOneToOne: false
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
        ]
      }
      registros_refraccion: {
        Row: {
          id: string
          paciente_id: string
          terapeuta_id: string
          turno_id: string | null
          sph_od: number | null
          cyl_od: number | null
          axis_od: number | null
          add_od: number | null
          av_od: string | null
          sph_oi: number | null
          cyl_oi: number | null
          axis_oi: number | null
          add_oi: number | null
          av_oi: string | null
          created_at: string
        }
        Insert: {
          id?: string
          paciente_id: string
          terapeuta_id: string
          turno_id?: string | null
          sph_od?: number | null
          cyl_od?: number | null
          axis_od?: number | null
          add_od?: number | null
          av_od?: string | null
          sph_oi?: number | null
          cyl_oi?: number | null
          axis_oi?: number | null
          add_oi?: number | null
          av_oi?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          paciente_id?: string
          terapeuta_id?: string
          turno_id?: string | null
          sph_od?: number | null
          cyl_od?: number | null
          axis_od?: number | null
          add_od?: number | null
          av_od?: string | null
          sph_oi?: number | null
          cyl_oi?: number | null
          axis_oi?: number | null
          add_oi?: number | null
          av_oi?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'registros_refraccion_paciente_id_fkey'
            columns: ['paciente_id']
            isOneToOne: false
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
        ]
      }
      // Tabla creada en Supabase fuera de este repo (ver nota de la sesión que
      // agregó el módulo de nota clínica por especialidad). Datos de módulos sin
      // tabla propia (Kinesiología, Odontología, Psicología, Clínica Médica):
      // un registro por nota guardada que tuvo algún dato cargado en su módulo.
      registros_especialidad: {
        Row: {
          id: string
          terapeuta_id: string
          paciente_id: string
          turno_id: string | null
          nota_id: string | null
          fecha: string
          especialidad: string
          datos: Record<string, unknown>
          created_at: string
        }
        Insert: {
          id?: string
          terapeuta_id: string
          paciente_id: string
          turno_id?: string | null
          nota_id?: string | null
          fecha: string
          especialidad: string
          datos: Record<string, unknown>
          created_at?: string
        }
        Update: {
          id?: string
          terapeuta_id?: string
          paciente_id?: string
          turno_id?: string | null
          nota_id?: string | null
          fecha?: string
          especialidad?: string
          datos?: Record<string, unknown>
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'registros_especialidad_paciente_id_fkey'
            columns: ['paciente_id']
            isOneToOne: false
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
        ]
      }
      menu_semanal: {
        Row: {
          id: string
          terapeuta_id: string
          paciente_id: string
          semana_inicio: string
          dia: string
          comida: string
          descripcion: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          terapeuta_id: string
          paciente_id: string
          semana_inicio: string
          dia: string
          comida: string
          descripcion?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          terapeuta_id?: string
          paciente_id?: string
          semana_inicio?: string
          dia?: string
          comida?: string
          descripcion?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'menu_semanal_paciente_id_fkey'
            columns: ['paciente_id']
            isOneToOne: false
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
        ]
      }
      distribucion_macros: {
        Row: {
          paciente_id: string
          terapeuta_id: string
          porcentaje_carbohidratos: number
          porcentaje_proteinas: number
          porcentaje_grasas: number
          kcal_objetivo: number | null
          updated_at: string
        }
        Insert: {
          paciente_id: string
          terapeuta_id: string
          porcentaje_carbohidratos?: number
          porcentaje_proteinas?: number
          porcentaje_grasas?: number
          kcal_objetivo?: number | null
          updated_at?: string
        }
        Update: {
          paciente_id?: string
          terapeuta_id?: string
          porcentaje_carbohidratos?: number
          porcentaje_proteinas?: number
          porcentaje_grasas?: number
          kcal_objetivo?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'distribucion_macros_paciente_id_fkey'
            columns: ['paciente_id']
            isOneToOne: true
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
        ]
      }
      testimonios: {
        Row: {
          id: string
          quote: string
          nombre: string
          rol: string
          avatar_url: string | null
          color_bg: string | null
          iniciales: string | null
          orden: number
          activo: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          quote: string
          nombre: string
          rol: string
          avatar_url?: string | null
          color_bg?: string | null
          iniciales?: string | null
          orden?: number
          activo?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          quote?: string
          nombre?: string
          rol?: string
          avatar_url?: string | null
          color_bg?: string | null
          iniciales?: string | null
          orden?: number
          activo?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      webinars: {
        Row: {
          id: string
          slug: string
          titulo: string
          bajada: string
          institucion: string | null
          imagen_url: string | null
          fecha_inicio: string
          duracion_min: number
          cierre_inscripcion: string
          url_videoconferencia: string
          estado: 'borrador' | 'publicado' | 'cancelado'
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          slug: string
          titulo: string
          bajada: string
          institucion?: string | null
          imagen_url?: string | null
          fecha_inicio: string
          duracion_min?: number
          cierre_inscripcion: string
          url_videoconferencia: string
          estado?: 'borrador' | 'publicado' | 'cancelado'
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          slug?: string
          titulo?: string
          bajada?: string
          institucion?: string | null
          imagen_url?: string | null
          fecha_inicio?: string
          duracion_min?: number
          cierre_inscripcion?: string
          url_videoconferencia?: string
          estado?: 'borrador' | 'publicado' | 'cancelado'
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      inscripciones_webinar: {
        Row: {
          id: string
          webinar_id: string
          nombre_apellido: string
          institucion: string | null
          email: string
          telefono: string
          especialidad: string
          respuestas: Record<string, unknown>
          consentimiento_at: string
          utm: Record<string, unknown> | null
          confirmacion_enviada_at: string | null
          recordatorio_1d_enviado_at: string | null
          recordatorio_30m_enviado_at: string | null
          postevento_enviado_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          webinar_id: string
          nombre_apellido: string
          institucion?: string | null
          email: string
          telefono: string
          especialidad: string
          respuestas?: Record<string, unknown>
          consentimiento_at?: string
          utm?: Record<string, unknown> | null
          confirmacion_enviada_at?: string | null
          recordatorio_1d_enviado_at?: string | null
          recordatorio_30m_enviado_at?: string | null
          postevento_enviado_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          webinar_id?: string
          nombre_apellido?: string
          institucion?: string | null
          email?: string
          telefono?: string
          especialidad?: string
          respuestas?: Record<string, unknown>
          consentimiento_at?: string
          utm?: Record<string, unknown> | null
          confirmacion_enviada_at?: string | null
          recordatorio_1d_enviado_at?: string | null
          recordatorio_30m_enviado_at?: string | null
          postevento_enviado_at?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'inscripciones_webinar_webinar_id_fkey'
            columns: ['webinar_id']
            isOneToOne: false
            referencedRelation: 'webinars'
            referencedColumns: ['id']
          },
        ]
      }
      colegios: {
        Row: {
          id: string
          nombre: string
          contacto_nombre: string | null
          contacto_email: string | null
          fecha_acuerdo: string | null
          activo: boolean
          created_at: string
        }
        Insert: {
          id?: string
          nombre: string
          contacto_nombre?: string | null
          contacto_email?: string | null
          fecha_acuerdo?: string | null
          activo?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          nombre?: string
          contacto_nombre?: string | null
          contacto_email?: string | null
          fecha_acuerdo?: string | null
          activo?: boolean
          created_at?: string
        }
        Relationships: []
      }
      codigos_descuento: {
        Row: {
          id: string
          colegio_id: string
          codigo: string
          porcentaje_descuento: number
          activo: boolean
          usos_maximos: number | null
          usos_actuales: number
          created_at: string
        }
        Insert: {
          id?: string
          colegio_id: string
          codigo: string
          porcentaje_descuento: number
          activo?: boolean
          usos_maximos?: number | null
          usos_actuales?: number
          created_at?: string
        }
        Update: {
          id?: string
          colegio_id?: string
          codigo?: string
          porcentaje_descuento?: number
          activo?: boolean
          usos_maximos?: number | null
          usos_actuales?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'codigos_descuento_colegio_id_fkey'
            columns: ['colegio_id']
            isOneToOne: false
            referencedRelation: 'colegios'
            referencedColumns: ['id']
          },
        ]
      }
      codigos_plan: {
        Row: {
          id: string
          codigo: string
          plan_slug: string
          vence_en: string | null
          usos_maximos: number | null
          usos_actuales: number
          limite_pacientes: number | null
          activo: boolean
          nota: string | null
          created_at: string
        }
        Insert: {
          id?: string
          codigo: string
          plan_slug: string
          vence_en?: string | null
          usos_maximos?: number | null
          usos_actuales?: number
          limite_pacientes?: number | null
          activo?: boolean
          nota?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          codigo?: string
          plan_slug?: string
          vence_en?: string | null
          usos_maximos?: number | null
          usos_actuales?: number
          limite_pacientes?: number | null
          activo?: boolean
          nota?: string | null
          created_at?: string
        }
        Relationships: []
      }
      plan_funcionalidades: {
        Row: {
          plan_id: string
          funcionalidad: string
        }
        Insert: {
          plan_id: string
          funcionalidad: string
        }
        Update: {
          plan_id?: string
          funcionalidad?: string
        }
        Relationships: [
          {
            foreignKeyName: 'plan_funcionalidades_plan_id_fkey'
            columns: ['plan_id']
            isOneToOne: false
            referencedRelation: 'planes'
            referencedColumns: ['id']
          },
        ]
      }
      planilla_templates: {
        Row: {
          id: string
          nombre_os: string
          slug: string
          requiere_firma_olografa: boolean
          aviso_firma: string | null
          config: Record<string, unknown>
          activa: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          nombre_os: string
          slug: string
          requiere_firma_olografa?: boolean
          aviso_firma?: string | null
          config: Record<string, unknown>
          activa?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          nombre_os?: string
          slug?: string
          requiere_firma_olografa?: boolean
          aviso_firma?: string | null
          config?: Record<string, unknown>
          activa?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      profesional_obras_sociales: {
        Row: {
          id: string
          terapeuta_id: string
          nombre: string
          cuit_os: string | null
          razon_social: string | null
          domicilio_os: string | null
          condicion_iva_os: string
          condicion_venta: string
          codigo_practica: string | null
          descripcion_practica: string | null
          honorario_por_sesion: number | null
          activa: boolean
          planilla_template_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          terapeuta_id: string
          nombre: string
          cuit_os?: string | null
          razon_social?: string | null
          domicilio_os?: string | null
          condicion_iva_os?: string
          condicion_venta?: string
          codigo_practica?: string | null
          descripcion_practica?: string | null
          honorario_por_sesion?: number | null
          activa?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          terapeuta_id?: string
          nombre?: string
          cuit_os?: string | null
          razon_social?: string | null
          domicilio_os?: string | null
          condicion_iva_os?: string
          condicion_venta?: string
          codigo_practica?: string | null
          descripcion_practica?: string | null
          honorario_por_sesion?: number | null
          activa?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      os_honorarios_historial: {
        Row: {
          id: string
          os_config_id: string
          honorario: number
          vigente_desde: string
          vigente_hasta: string | null
          created_at: string
        }
        Insert: {
          id?: string
          os_config_id: string
          honorario: number
          vigente_desde?: string
          vigente_hasta?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          os_config_id?: string
          honorario?: number
          vigente_desde?: string
          vigente_hasta?: string | null
        }
        Relationships: []
      }
      liquidaciones: {
        Row: {
          id: string
          terapeuta_id: string
          os_config_id: string
          periodo_mes: number
          periodo_anio: number
          estado: 'borrador' | 'generada' | 'presentada' | 'cobrada'
          total_sesiones: number
          total_importe: number
          excel_url: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          terapeuta_id: string
          os_config_id: string
          periodo_mes: number
          periodo_anio: number
          estado?: 'borrador' | 'generada' | 'presentada' | 'cobrada'
          total_sesiones?: number
          total_importe?: number
          excel_url?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          estado?: 'borrador' | 'generada' | 'presentada' | 'cobrada'
          total_sesiones?: number
          total_importe?: number
          excel_url?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      liquidacion_items: {
        Row: {
          id: string
          liquidacion_id: string
          paciente_id: string
          numero_afiliado: string | null
          numero_autorizacion: string | null
          cantidad_sesiones: number
          honorario_unitario: number
          importe_total: number
          fecha_liquidacion: string
          observaciones: string | null
          created_at: string
        }
        Insert: {
          id?: string
          liquidacion_id: string
          paciente_id: string
          numero_afiliado?: string | null
          numero_autorizacion?: string | null
          cantidad_sesiones: number
          honorario_unitario: number
          importe_total: number
          fecha_liquidacion: string
          observaciones?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          cantidad_sesiones?: number
          honorario_unitario?: number
          importe_total?: number
          observaciones?: string | null
        }
        Relationships: []
      }
      entrevistas: {
        Row: {
          id: string
          terapeuta_id: string
          nombre: string
          apellido: string
          telefono: string | null
          email: string | null
          fecha: string
          hora: string
          duracion: number
          costo: number | null
          moneda: string
          notas: string | null
          estado: 'pendiente' | 'realizada' | 'cancelada' | 'convertida'
          paciente_id: string | null
          google_event_id: string | null
          es_sobreturno: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          terapeuta_id: string
          nombre: string
          apellido: string
          telefono?: string | null
          email?: string | null
          fecha: string
          hora: string
          duracion?: number
          costo?: number | null
          moneda?: string
          notas?: string | null
          estado?: 'pendiente' | 'realizada' | 'cancelada' | 'convertida'
          paciente_id?: string | null
          google_event_id?: string | null
          es_sobreturno?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          nombre?: string
          apellido?: string
          telefono?: string | null
          email?: string | null
          fecha?: string
          hora?: string
          duracion?: number
          costo?: number | null
          moneda?: string
          notas?: string | null
          estado?: 'pendiente' | 'realizada' | 'cancelada' | 'convertida'
          paciente_id?: string | null
          google_event_id?: string | null
          es_sobreturno?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      archivos_paciente: {
        Row: {
          id: string
          paciente_id: string
          terapeuta_id: string
          nombre: string
          categoria: 'laboratorio' | 'imagenes' | 'documentos' | 'otros'
          google_drive_file_id: string
          google_drive_url: string
          mime_type: string
          tamanio_bytes: number
          fecha_estudio: string | null
          descripcion: string | null
          created_at: string
        }
        Insert: {
          id?: string
          paciente_id: string
          terapeuta_id: string
          nombre: string
          categoria: 'laboratorio' | 'imagenes' | 'documentos' | 'otros'
          google_drive_file_id: string
          google_drive_url: string
          mime_type: string
          tamanio_bytes: number
          fecha_estudio?: string | null
          descripcion?: string | null
          created_at?: string
        }
        Update: {
          nombre?: string
          categoria?: 'laboratorio' | 'imagenes' | 'documentos' | 'otros'
          fecha_estudio?: string | null
          descripcion?: string | null
        }
        Relationships: []
      }
      profesional_mp_credenciales: {
        Row: {
          terapeuta_id: string
          access_token: string
          refresh_token: string | null
          token_expiry: string | null
          updated_at: string
        }
        Insert: {
          terapeuta_id: string
          access_token: string
          refresh_token?: string | null
          token_expiry?: string | null
          updated_at?: string
        }
        Update: {
          access_token?: string
          refresh_token?: string | null
          token_expiry?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      google_calendar_tokens: {
        Row: {
          id: string
          terapeuta_id: string
          access_token: string
          refresh_token: string
          token_expiry: string
          calendar_id?: string
          sync_enabled?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          access_token?: string
          refresh_token?: string
          token_expiry?: string
          calendar_id?: string
          sync_enabled?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      informes_medicos: {
        Row: {
          id: string
          terapeuta_id: string
          paciente_id: string
          tipo_solicitud: string
          diagnostico_cie10_codigo: string | null
          diagnostico_cie10_descripcion: string | null
          periodo_desde: string
          periodo_hasta: string
          observaciones_profesional: string | null
          contenido_generado: string
          estado: string
          pdf_drive_url: string | null
          pdf_drive_file_id: string | null
          created_at: string
          firmado_at: string | null
          updated_at: string
        }
        Insert: {
          id?: string
          terapeuta_id: string
          paciente_id: string
          tipo_solicitud: string
          diagnostico_cie10_codigo?: string | null
          diagnostico_cie10_descripcion?: string | null
          periodo_desde: string
          periodo_hasta: string
          observaciones_profesional?: string | null
          contenido_generado: string
          estado?: string
          pdf_drive_url?: string | null
          pdf_drive_file_id?: string | null
          created_at?: string
          firmado_at?: string | null
          updated_at?: string
        }
        Update: {
          tipo_solicitud?: string
          diagnostico_cie10_codigo?: string | null
          diagnostico_cie10_descripcion?: string | null
          periodo_desde?: string
          periodo_hasta?: string
          observaciones_profesional?: string | null
          contenido_generado?: string
          estado?: string
          pdf_drive_url?: string | null
          pdf_drive_file_id?: string | null
          firmado_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      suscripciones: {
        Row: {
          id: string
          terapeuta_id: string
          plan: 'esencial' | 'profesional' | 'premium'
          modalidad: 'mensual' | 'anual'
          mp_preapproval_id: string | null
          mp_preapproval_plan_id: string | null
          estado: 'pending' | 'authorized' | 'paused' | 'cancelled'
          monto: number
          suscripcion_inicio: string | null
          suscripcion_fin: string | null
          mora_desde: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          terapeuta_id: string
          plan: 'esencial' | 'profesional' | 'premium'
          modalidad: 'mensual' | 'anual'
          mp_preapproval_id?: string | null
          mp_preapproval_plan_id?: string | null
          estado?: 'pending' | 'authorized' | 'paused' | 'cancelled'
          monto: number
          suscripcion_inicio?: string | null
          suscripcion_fin?: string | null
          mora_desde?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          estado?: 'pending' | 'authorized' | 'paused' | 'cancelled'
          mp_preapproval_id?: string | null
          suscripcion_inicio?: string | null
          suscripcion_fin?: string | null
          mora_desde?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      // NOTA: tipado manual — estas tablas se crearon directo en el SQL Editor
      // (mismo patrón sin migración versionada que otras tablas de este repo).
      // Verificar contra el esquema real antes de asumir nombres/tipos exactos.
      habitos_comidas: {
        Row: {
          id: string
          paciente_id: string
          terapeuta_id: string
          comida: string
          hora_semana: string | null
          hora_finde: string | null
          descripcion: string | null
        }
        Insert: {
          id?: string
          paciente_id: string
          terapeuta_id: string
          comida: string
          hora_semana?: string | null
          hora_finde?: string | null
          descripcion?: string | null
        }
        Update: {
          hora_semana?: string | null
          hora_finde?: string | null
          descripcion?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'habitos_comidas_paciente_id_fkey'
            columns: ['paciente_id']
            isOneToOne: false
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
        ]
      }
      habitos_generales: {
        Row: {
          paciente_id: string
          terapeuta_id: string
          actividad_fisica: boolean | null
          actividad_frecuencia_dias: number | null
          actividad_tipo: string | null
          agua_cantidad: number | null
          agua_unidad: string | null
          sueno_horas: number | null
          gaseosas_frecuencia: string | null
          alcohol_frecuencia: string | null
          tabaco: boolean | null
          tabaco_cantidad: number | null
          drogas_consumo: string | null
          drogas_detalle: string | null
          notas_generales: string | null
          updated_at: string
        }
        Insert: {
          paciente_id: string
          terapeuta_id: string
          actividad_fisica?: boolean | null
          actividad_frecuencia_dias?: number | null
          actividad_tipo?: string | null
          agua_cantidad?: number | null
          agua_unidad?: string | null
          sueno_horas?: number | null
          gaseosas_frecuencia?: string | null
          alcohol_frecuencia?: string | null
          tabaco?: boolean | null
          tabaco_cantidad?: number | null
          drogas_consumo?: string | null
          drogas_detalle?: string | null
          notas_generales?: string | null
          updated_at?: string
        }
        Update: {
          actividad_fisica?: boolean | null
          actividad_frecuencia_dias?: number | null
          actividad_tipo?: string | null
          agua_cantidad?: number | null
          agua_unidad?: string | null
          sueno_horas?: number | null
          gaseosas_frecuencia?: string | null
          alcohol_frecuencia?: string | null
          tabaco?: boolean | null
          tabaco_cantidad?: number | null
          drogas_consumo?: string | null
          drogas_detalle?: string | null
          notas_generales?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'habitos_generales_paciente_id_fkey'
            columns: ['paciente_id']
            isOneToOne: true
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
        ]
      }
      planes_alimentarios: {
        Row: {
          id: string
          terapeuta_id: string
          paciente_id: string
          nombre: string
          estado: string
          modo: string
          objetivo_titulo: string | null
          objetivo_nota: string | null
          indicaciones: string | null
          fecha_fin: string | null
          mostrar_macros_paciente: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          terapeuta_id: string
          paciente_id: string
          nombre: string
          estado?: string
          modo?: string
          objetivo_titulo?: string | null
          objetivo_nota?: string | null
          indicaciones?: string | null
          fecha_fin?: string | null
          mostrar_macros_paciente?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          nombre?: string
          estado?: string
          modo?: string
          objetivo_titulo?: string | null
          objetivo_nota?: string | null
          indicaciones?: string | null
          fecha_fin?: string | null
          mostrar_macros_paciente?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'planes_alimentarios_paciente_id_fkey'
            columns: ['paciente_id']
            isOneToOne: false
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
        ]
      }
      plan_comidas: {
        Row: {
          id: string
          plan_id: string
          terapeuta_id: string
          dia_semana: string
          tipo_comida: string
          hora: string | null
          nota: string | null
          orden: number
          created_at: string
        }
        Insert: {
          id?: string
          plan_id: string
          terapeuta_id: string
          dia_semana: string
          tipo_comida: string
          hora?: string | null
          nota?: string | null
          orden?: number
          created_at?: string
        }
        Update: {
          dia_semana?: string
          tipo_comida?: string
          hora?: string | null
          nota?: string | null
          orden?: number
        }
        Relationships: [
          {
            foreignKeyName: 'plan_comidas_plan_id_fkey'
            columns: ['plan_id']
            isOneToOne: false
            referencedRelation: 'planes_alimentarios'
            referencedColumns: ['id']
          },
        ]
      }
      plan_comida_items: {
        Row: {
          id: string
          comida_id: string
          terapeuta_id: string
          tipo: string
          contenido_texto: string | null
          alimento_fuente: string | null
          alimento_id: string | null
          cantidad_gramos: number | null
          orden: number
          created_at: string
        }
        Insert: {
          id?: string
          comida_id: string
          terapeuta_id: string
          tipo: string
          contenido_texto?: string | null
          alimento_fuente?: string | null
          alimento_id?: string | null
          cantidad_gramos?: number | null
          orden?: number
          created_at?: string
        }
        Update: {
          tipo?: string
          contenido_texto?: string | null
          alimento_fuente?: string | null
          alimento_id?: string | null
          cantidad_gramos?: number | null
          orden?: number
        }
        Relationships: [
          {
            foreignKeyName: 'plan_comida_items_comida_id_fkey'
            columns: ['comida_id']
            isOneToOne: false
            referencedRelation: 'plan_comidas'
            referencedColumns: ['id']
          },
        ]
      }
      plan_compartidos: {
        Row: {
          id: string
          plan_id: string
          terapeuta_id: string
          token: string
          creado_en: string
          vence_en: string | null
          revocado_en: string | null
          enviado_a: string | null
          enviado_en: string | null
        }
        Insert: {
          id?: string
          plan_id: string
          terapeuta_id: string
          token: string
          creado_en?: string
          vence_en?: string | null
          revocado_en?: string | null
          enviado_a?: string | null
          enviado_en?: string | null
        }
        Update: {
          vence_en?: string | null
          revocado_en?: string | null
          enviado_a?: string | null
          enviado_en?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'plan_compartidos_plan_id_fkey'
            columns: ['plan_id']
            isOneToOne: false
            referencedRelation: 'planes_alimentarios'
            referencedColumns: ['id']
          },
        ]
      }
      vademecum_alimentos: {
        Row: {
          id: string
          fuente: string
          nombre: string
          grupo: string
          image_url: string | null
          image_status: 'pending' | 'generating' | 'ready' | 'failed'
          image_updated_at: string | null
        }
        Insert: {
          id?: string
          fuente: string
          nombre: string
          grupo: string
          image_url?: string | null
          image_status?: 'pending' | 'generating' | 'ready' | 'failed'
          image_updated_at?: string | null
        }
        Update: {
          nombre?: string
          grupo?: string
          image_url?: string | null
          image_status?: 'pending' | 'generating' | 'ready' | 'failed'
          image_updated_at?: string | null
        }
        Relationships: []
      }
      vademecum_nutrientes: {
        Row: {
          id: string
          codigo: string
          nombre: string
          unidad: string
        }
        Insert: {
          id?: string
          codigo: string
          nombre: string
          unidad: string
        }
        Update: {
          nombre?: string
          unidad?: string
        }
        Relationships: []
      }
      vademecum_alimento_nutrientes: {
        Row: {
          alimento_id: string
          nutriente_codigo: string
          valor: number
        }
        Insert: {
          alimento_id: string
          nutriente_codigo: string
          valor: number
        }
        Update: {
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: 'vademecum_alimento_nutrientes_alimento_id_fkey'
            columns: ['alimento_id']
            isOneToOne: false
            referencedRelation: 'vademecum_alimentos'
            referencedColumns: ['id']
          },
        ]
      }
      vademecum_off_sync_control: {
        Row: {
          id: string
          ultima_sync_exitosa: string | null
          updated_at: string
        }
        Insert: {
          id?: string
          ultima_sync_exitosa?: string | null
          updated_at?: string
        }
        Update: {
          ultima_sync_exitosa?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      profesional_matriculas: {
        Row: {
          id: string
          profesional_id: string
          tipo: string | null
          provincia: string | null
          jurisdiccion_codigo: string | null
          jurisdiccion_nombre: string | null
          numero: string
          profesion_codigo: string | null
          profesion_nombre: string | null
          especialidades: unknown
          emisor_codigo: string | null
          emisor_nombre: string | null
          fecha_desde: string | null
          fecha_hasta: string | null
          habilitada: boolean | null
          origen: string
          verificada: boolean
          verificada_at: string | null
          es_principal: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          profesional_id: string
          tipo?: string | null
          provincia?: string | null
          jurisdiccion_codigo?: string | null
          jurisdiccion_nombre?: string | null
          numero: string
          profesion_codigo?: string | null
          profesion_nombre?: string | null
          especialidades?: unknown
          emisor_codigo?: string | null
          emisor_nombre?: string | null
          fecha_desde?: string | null
          fecha_hasta?: string | null
          habilitada?: boolean | null
          origen?: string
          verificada?: boolean
          verificada_at?: string | null
          es_principal?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          profesional_id?: string
          tipo?: string | null
          provincia?: string | null
          jurisdiccion_codigo?: string | null
          jurisdiccion_nombre?: string | null
          numero?: string
          profesion_codigo?: string | null
          profesion_nombre?: string | null
          especialidades?: unknown
          emisor_codigo?: string | null
          emisor_nombre?: string | null
          fecha_desde?: string | null
          fecha_hasta?: string | null
          habilitada?: boolean | null
          origen?: string
          verificada?: boolean
          verificada_at?: string | null
          es_principal?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      refeps_verificaciones: {
        Row: {
          id: string
          profesional_id: string
          codigo_refeps: string
          estado: string
          http_status: number | null
          practitioner_id: string | null
          respuesta: Record<string, unknown> | null
          consentimiento_at: string | null
          consultado_at: string
        }
        Insert: {
          id?: string
          profesional_id: string
          codigo_refeps: string
          estado: string
          http_status?: number | null
          practitioner_id?: string | null
          respuesta?: Record<string, unknown> | null
          consentimiento_at?: string | null
          consultado_at?: string
        }
        Update: {
          profesional_id?: string
          codigo_refeps?: string
          estado?: string
          http_status?: number | null
          practitioner_id?: string | null
          respuesta?: Record<string, unknown> | null
          consentimiento_at?: string | null
          consultado_at?: string
        }
        Relationships: []
      }
      vendedores: {
        Row: {
          id: string
          user_id: string
          colegio_id: string
          nombre: string
          apellido: string
          email: string
          comision_pct: number
          meses_comision: number
          dias_colchon: number
          activo: boolean
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          colegio_id: string
          nombre: string
          apellido: string
          email: string
          comision_pct?: number
          meses_comision?: number
          dias_colchon?: number
          activo?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          colegio_id?: string
          nombre?: string
          apellido?: string
          email?: string
          comision_pct?: number
          meses_comision?: number
          dias_colchon?: number
          activo?: boolean
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'vendedores_colegio_id_fkey'
            columns: ['colegio_id']
            isOneToOne: false
            referencedRelation: 'colegios'
            referencedColumns: ['id']
          },
        ]
      }
      comisiones: {
        Row: {
          id: string
          vendedor_id: string
          mp_payment_id: string
          pago_suscripcion_id: string | null
          terapeuta_id: string | null
          terapeuta_nombre: string | null
          mes_numero: number
          monto_cobrado: number
          monto_neto: number
          comision_pct: number
          monto_comision: number
          estado: string
          liquidacion_id: string | null
          fecha_pago: string
          created_at: string
        }
        Insert: {
          id?: string
          vendedor_id: string
          mp_payment_id: string
          pago_suscripcion_id?: string | null
          terapeuta_id?: string | null
          terapeuta_nombre?: string | null
          mes_numero: number
          monto_cobrado: number
          monto_neto: number
          comision_pct: number
          monto_comision: number
          estado?: string
          liquidacion_id?: string | null
          fecha_pago: string
          created_at?: string
        }
        Update: {
          id?: string
          vendedor_id?: string
          mp_payment_id?: string
          pago_suscripcion_id?: string | null
          terapeuta_id?: string | null
          terapeuta_nombre?: string | null
          mes_numero?: number
          monto_cobrado?: number
          monto_neto?: number
          comision_pct?: number
          monto_comision?: number
          estado?: string
          liquidacion_id?: string | null
          fecha_pago?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'comisiones_vendedor_id_fkey'
            columns: ['vendedor_id']
            isOneToOne: false
            referencedRelation: 'vendedores'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'comisiones_liquidacion_id_fkey'
            columns: ['liquidacion_id']
            isOneToOne: false
            referencedRelation: 'liquidaciones_vendedor'
            referencedColumns: ['id']
          },
        ]
      }
      liquidaciones_vendedor: {
        Row: {
          id: string
          vendedor_id: string
          total: number
          cantidad: number
          notas: string | null
          pagada_at: string
          created_at: string
        }
        Insert: {
          id?: string
          vendedor_id: string
          total: number
          cantidad: number
          notas?: string | null
          pagada_at?: string
          created_at?: string
        }
        Update: {
          id?: string
          vendedor_id?: string
          total?: number
          cantidad?: number
          notas?: string | null
          pagada_at?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'liquidaciones_vendedor_vendedor_id_fkey'
            columns: ['vendedor_id']
            isOneToOne: false
            referencedRelation: 'vendedores'
            referencedColumns: ['id']
          },
        ]
      }
      pacientes_fusiones: {
        Row: {
          id: string
          terapeuta_id: string
          paciente_queda_id: string
          paciente_absorbido_id: string
          ficha_queda_antes: Record<string, unknown>
          ficha_absorbida: Record<string, unknown>
          movidos: Record<string, unknown>
          descartados: Record<string, unknown>
          created_at: string
        }
        Insert: {
          id?: string
          terapeuta_id: string
          paciente_queda_id: string
          paciente_absorbido_id: string
          ficha_queda_antes: Record<string, unknown>
          ficha_absorbida: Record<string, unknown>
          movidos?: Record<string, unknown>
          descartados?: Record<string, unknown>
          created_at?: string
        }
        Update: {
          id?: string
          terapeuta_id?: string
          paciente_queda_id?: string
          paciente_absorbido_id?: string
          ficha_queda_antes?: Record<string, unknown>
          ficha_absorbida?: Record<string, unknown>
          movidos?: Record<string, unknown>
          descartados?: Record<string, unknown>
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'pacientes_fusiones_paciente_queda_id_fkey'
            columns: ['paciente_queda_id']
            isOneToOne: false
            referencedRelation: 'pacientes'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      vendedor_get_resumen: {
        Args: Record<string, never>
        Returns: {
          registrados: number
          en_trial: number
          trials_por_vencer: number
          pagando: number
          bloqueados: number
          comision_mes: number
          comision_por_cobrar: number
          comision_liquidable: number
          comision_liquidada: number
          proyeccion_mensual: number
          comision_pct: number
          meses_comision: number
        }[]
      }
      vendedor_get_clientes: {
        Args: Record<string, never>
        Returns: {
          id: string
          nombre: string
          apellido: string
          email: string
          telefono: string | null
          especialidad: string | null
          created_at: string
          last_sign_in_at: string | null
          estado_cuenta: string
          plan: string
          trial_fin: string | null
          dias_trial_restantes: number | null
          pacientes: number
          turnos: number
          primer_pago: string | null
          ultimo_pago: string | null
          mes_comision: number | null
          comision_generada: number
        }[]
      }
      vendedor_get_comisiones: {
        Args: Record<string, never>
        Returns: {
          id: string
          terapeuta_nombre: string | null
          mes_numero: number
          fecha_pago: string
          monto_cobrado: number
          monto_neto: number
          monto_comision: number
          estado: string
          liquidada_at: string | null
        }[]
      }
      ops_get_vendedores: {
        Args: Record<string, never>
        Returns: {
          id: string
          nombre: string
          apellido: string
          email: string
          codigo: string
          activo: boolean
          comision_pct: number
          meses_comision: number
          dias_colchon: number
          registrados: number
          pagando: number
          comision_por_liquidar: number
          comision_liquidable: number
          comision_liquidada: number
        }[]
      }
      ops_liquidar_vendedor: {
        Args: { p_vendedor_id: string; p_notas?: string | null }
        Returns:
          | { success: true; liquidacion_id: string; total: number; cantidad: number }
          | { success: false; error: 'no_autorizado' | 'vendedor_inexistente' | 'sin_comisiones_liquidables' }
      }
      get_interconsultas: {
        Args: { p_paciente_id: string }
        Returns: Interconsulta[]
      }
      admin_get_profiles: {
        Args: { p_search?: string | null }
        Returns: ProfileWithLastSignIn[]
      }
      admin_get_last_sign_in: {
        Args: { p_id: string }
        Returns: string | null
      }
      get_inactive_trial_profiles: {
        Args: Record<string, never>
        Returns: { id: string; nombre: string; email: string }[]
      }
      admin_validar_pacientes_obra_social: {
        Args: { p_nombre_original: string; p_nombre_final: string }
        Returns: void
      }
      aplicar_codigo_descuento: {
        Args: { p_profile_id: string; p_codigo: string }
        Returns:
          | { success: true; porcentaje_descuento: number }
          | { success: false; error: 'codigo_invalido' | 'usos_agotados' | 'ya_tiene_codigo' }
      }
      get_pacientes_colaborador: {
        Args: Record<string, never>
        Returns: PacienteColaboradorRow[]
      }
      actualizar_paciente_colaborador: {
        Args: { p_paciente_id: string; p_datos: DatosContactoPaciente }
        Returns: undefined
      }
      crear_paciente_colaborador: {
        Args: { p_datos: Omit<DatosContactoPaciente, 'activo'> }
        Returns: string
      }
      unificar_pacientes: {
        Args: {
          p_terapeuta_id: string
          p_queda_id: string
          p_absorbido_id: string
          p_elecciones?: Record<string, 'queda' | 'absorbida'>
        }
        Returns: { fusion_id: string; paciente_id: string; movidos: Record<string, number> }
      }
      resumen_ficha_paciente: {
        Args: { p_terapeuta_id: string; p_paciente_id: string }
        Returns: Record<string, number>
      }
    }
    Enums: {
      estado_turno: 'cancelado' | 'confirmado' | 'no_asistio' | 'pendiente' | 'realizado'
      modalidad_turno: 'presencial' | 'telefonica' | 'videollamada'
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

export type Profile = Database['public']['Tables']['profiles']['Row']
export type Paciente = Database['public']['Tables']['pacientes']['Row']
export type PacienteFusion = Database['public']['Tables']['pacientes_fusiones']['Row']
export type PacienteAcceso = Database['public']['Tables']['paciente_accesos']['Row']
export type PortalRegistro = Database['public']['Tables']['portal_registros']['Row']
export type TurnoRow = Database['public']['Tables']['turnos']['Row']
export type EstadoTurno = Database['public']['Enums']['estado_turno']
export type ModalidadTurno = Database['public']['Enums']['modalidad_turno']
export type NotaClinica = Database['public']['Tables']['notas_clinicas']['Row']
export type ObjetivoTerapeutico = Database['public']['Tables']['objetivos_terapeuticos']['Row']
export type MedicacionPaciente = Database['public']['Tables']['medicacion_paciente']['Row']
export type AdminUser = Database['public']['Tables']['admin_users']['Row']
export type Configuracion = Database['public']['Tables']['configuracion']['Row']
export type TurnoRecurrente = Database['public']['Tables']['turnos_recurrentes']['Row']
export type ObraSocial = Database['public']['Tables']['obras_sociales']['Row']
export type Plan = Database['public']['Tables']['planes']['Row']
export type RegistroAntropometrico = Database['public']['Tables']['registros_antropometricos']['Row']
export type RegistroRefraccion = Database['public']['Tables']['registros_refraccion']['Row']
export type RegistroPIO = Database['public']['Tables']['registros_pio']['Row']
export type AntropometriaCompartido = Database['public']['Tables']['antropometria_compartidos']['Row']
export type AntropometriaRango = Database['public']['Tables']['antropometria_rangos']['Row']
export type RegistroEspecialidad = Database['public']['Tables']['registros_especialidad']['Row']
export type EmailLog = Database['public']['Tables']['email_log']['Row']
export type Colegio = Database['public']['Tables']['colegios']['Row']
export type CodigoDescuento = Database['public']['Tables']['codigos_descuento']['Row']
export type CodigoPlan = Database['public']['Tables']['codigos_plan']['Row']
export type ModuloConfig = {
  modulo_id: string
  nombre: string
  descripcion: string | null
  icono: string
  ruta: string
  planes: string[]
  activo: boolean
}
export type PlanFuncionalidad = Database['public']['Tables']['plan_funcionalidades']['Row']
export type PlanFeature = {
  id: string
  plan_id: string
  texto: string
  incluido: boolean
  orden: number
  activo: boolean
}
export type ProfesionalObraSocial = Database['public']['Tables']['profesional_obras_sociales']['Row']
export type OsHonorariosHistorial = Database['public']['Tables']['os_honorarios_historial']['Row']
export type Liquidacion = Database['public']['Tables']['liquidaciones']['Row']
export type LiquidacionItem = Database['public']['Tables']['liquidacion_items']['Row']
export type GoogleCalendarToken = Database['public']['Tables']['google_calendar_tokens']['Row']
export type Entrevista = Database['public']['Tables']['entrevistas']['Row']
export type ArchivoPaciente = Database['public']['Tables']['archivos_paciente']['Row']
export type InformeMedico = Database['public']['Tables']['informes_medicos']['Row']
export type MenuSemanalItem = Database['public']['Tables']['menu_semanal']['Row']
export type DistribucionMacros = Database['public']['Tables']['distribucion_macros']['Row']
export type PlanAlimentario = Database['public']['Tables']['planes_alimentarios']['Row']
export type PlanComida = Database['public']['Tables']['plan_comidas']['Row']
export type PlanComidaItem = Database['public']['Tables']['plan_comida_items']['Row']
export type PlanCompartido = Database['public']['Tables']['plan_compartidos']['Row']
export type HabitoComida = Database['public']['Tables']['habitos_comidas']['Row']
export type HabitosGenerales = Database['public']['Tables']['habitos_generales']['Row']
export type VademecumAlimento = Database['public']['Tables']['vademecum_alimentos']['Row']
export type VademecumNutriente = Database['public']['Tables']['vademecum_nutrientes']['Row']
export type VademecumAlimentoNutriente = Database['public']['Tables']['vademecum_alimento_nutrientes']['Row']
export type Testimonio = Database['public']['Tables']['testimonios']['Row']
export type Webinar = Database['public']['Tables']['webinars']['Row']
export type InscripcionWebinar = Database['public']['Tables']['inscripciones_webinar']['Row']
export type Sucursal = Database['public']['Tables']['sucursales']['Row']
export type HorarioSucursal = Database['public']['Tables']['horarios_sucursal']['Row']
export type TipoTurno = Database['public']['Tables']['tipos_turno']['Row']
export type TipoTurnoSucursal = Database['public']['Tables']['tipos_turno_sucursales']['Row']

export type PlanConFuncionalidades = Plan & {
  plan_funcionalidades: { funcionalidad: string }[]
}

export type Cobro = Database['public']['Tables']['cobros']['Row']
export type EstadoPago = 'pendiente' | 'pagado' | 'pago_parcial' | 'bonificado'

export interface Turno extends TurnoRow {
  paciente?: Paciente
}

// Idéntico al Row de `pacientes` — definido standalone (no como
// Database['public']['Tables']['pacientes']['Row']) porque esta función
// se referencia desde dentro de Functions, dentro del propio tipo
// Database, y esa auto-referencia resolvía a `any` en vez del tipo real.
export type PacienteColaboradorRow = {
  id: string
  terapeuta_id: string
  nombre: string
  apellido: string
  dni: string | null
  tipo_documento: string | null
  fecha_nacimiento: string | null
  genero: string | null
  sexo: string | null
  nacionalidad: string | null
  ocupacion: string | null
  estado_civil: string | null
  telefono: string | null
  email: string | null
  domicilio: string | null
  contacto_emergencia_nombre: string | null
  contacto_emergencia_telefono: string | null
  obra_social: string | null
  numero_afiliado: string | null
  plan_obra_social: string | null
  numero_autorizacion: string | null
  autorizacion_vigencia_desde: string | null
  autorizacion_vigencia_hasta: string | null
  os_nombre_libre: string | null
  os_plan_libre: string | null
  os_pendiente_validacion: boolean
  os_config_id: string | null
  modalidad_tratamiento: string | null
  frecuencia_sesiones: string | null
  honorarios: number | null
  moneda_preferida: string
  cobrar_inasistencias: boolean | null
  firma_paciente_url: string | null
  activo: boolean
  created_at: string
  updated_at: string
  // avatar_path/avatar_updated_at sí vienen de get_pacientes_colaborador()
  // (agregados a su SELECT, Fase 3b). avatar_origen sigue sin estar ahí — se
  // completa aparte con service_role donde hace falta. Ver pacientes/[id]/page.tsx.
  avatar_path: string | null
  avatar_updated_at: string | null
  avatar_origen: 'profesional' | 'paciente' | null
}

export type DatosContactoPaciente = {
  nombre?: string
  apellido?: string
  dni?: string | null
  fecha_nacimiento?: string | null
  telefono?: string | null
  email?: string | null
  genero?: string | null
  nacionalidad?: string | null
  estado_civil?: string | null
  domicilio?: string | null
  ocupacion?: string | null
  contacto_emergencia_nombre?: string | null
  contacto_emergencia_telefono?: string | null
  obra_social?: string | null
  plan_obra_social?: string | null
  os_nombre_libre?: string | null
  os_plan_libre?: string | null
  os_pendiente_validacion?: boolean
  os_config_id?: string | null
  numero_afiliado?: string | null
  numero_autorizacion?: string | null
  autorizacion_vigencia_desde?: string | null
  autorizacion_vigencia_hasta?: string | null
  modalidad_tratamiento?: string | null
  frecuencia_sesiones?: string | null
  honorarios?: number | null
  moneda_preferida?: string
  cobrar_inasistencias?: boolean | null
  activo?: boolean
  firma_paciente_url?: string | null
}

export type Interconsulta = {
  nombre: string
  apellido: string
  especialidad: string | null
  telefono: string | null
  email: string | null
}

export type ProfileWithLastSignIn = {
  id: string
  nombre: string
  apellido: string
  email: string
  especialidad: string | null
  created_at: string
  last_sign_in_at: string | null
  email_confirmed_at: string | null
  plan: 'esencial' | 'profesional' | 'premium' | 'bonificado' | 'gratis'
  estado_cuenta: 'trial' | 'activa' | 'bloqueada' | 'cancelada'
  trial_fin: string
  suscripcion_fin: string | null
  onboarding_skipped: boolean
  onboarding_max_step_reached: number
}
