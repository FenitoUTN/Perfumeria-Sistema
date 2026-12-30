# Perfumería · Cobros

Aplicación móvil para ventas a pagos y cobro por zonas. Usa Next.js, Supabase Auth y Postgres. Los importes son colones enteros y el día de negocio se calcula en `America/Costa_Rica`.

## Desarrollo

1. Usa Node.js 22 o posterior y ejecuta `npm ci`.
2. Con Supabase CLI y Docker, ejecuta `supabase start` y aplica las migraciones con `supabase migration up --local`. Para un proyecto remoto **dedicado a pruebas**, enlázalo con `supabase link --project-ref <referencia>` y aplica el esquema con `supabase db push`.
3. Copia `.env.example` a `.env.local` y agrega la URL y la clave publicable del proyecto. Ejecuta `npm run dev`.
4. Ejecuta `npm run check`, `npm test` y `npm run build`. Las pruebas de base de datos corren las migraciones sobre PostgreSQL mediante PGlite, con roles y usuarios de prueba. No necesitan credenciales ni red.

### Cuentas y datos de prueba

En una base nueva de prueba, ejecuta `npm run seed:demo`. Además de las variables de conexión, la carga requiere `DEMO_SUPABASE_URL` con la misma URL de prueba, `SUPABASE_SECRET_KEY` y `DEMO_PASSPHRASE` de al menos 12 caracteres. Ponlas en `.env.local` o en el entorno de la terminal. Node carga el archivo si existe. Usa una contraseña de prueba elegida por ti y conserva la misma para reejecutar la carga. La aplicación en Vercel solo requiere `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY`.

En un proyecto configurado manualmente, crea las cuentas desde Supabase Auth y desactiva el registro público. Inserta un perfil por usuario, con su UUID de Auth y rol `admin` o `collector`. Vincula el perfil de cada cobrador a sus zonas en `collector_zones`. La base valida los permisos incluso en solicitudes directas.

## Uso

- **Ventas.** El administrador y el cobrador pueden vender dentro de su alcance. El inventario se descuenta al emitir la tarjeta. En Perfumes, el nuevo conteo es opcional al editar y se registra como movimiento de inventario cuando cambia.
- **Cobros.** Los abonos vigentes se aplican a las cuotas más antiguas primero. Quincenal es cada 15 días. Mensual conserva el día de origen y usa el último día del mes cuando corresponde. La cuota pendiente queda atrasada al día siguiente.
- **Anulaciones.** Administración confirma y documenta la anulación de un abono. La prima forma parte de la venta. El historial muestra los movimientos anulados y recalcula la columna de saldo con los pagos vigentes.
- **Importación.** Administración puede migrar una tarjeta de papel usando la prima original y el total de abonos a la fecha de corte. Ese total se conserva en un movimiento de apertura. Las ventas y abonos históricos importados quedan fuera de los indicadores de actividad nueva.
- **Reportes.** Ventas y ganancia bruta (precio menos costo de las unidades vendidas) usan la fecha de venta. Cobros usan la fecha del pago y excluyen las anulaciones de sus totales. Atrasos refleja la fecha actual. El Excel conserva las hojas por categoría.
- **Comprobantes.** WhatsApp abre un texto preparado para revisar y enviar. En la tarjeta, selecciona «Imprimir o guardar PDF» y usa el diálogo de impresión del dispositivo.

## Hospedaje y respaldo

Para una demo no comercial en Vercel Hobby, importa el repositorio como Next.js, configura las dos variables de conexión en el entorno de prueba y usa la base con datos ficticios. Usa el mismo esquema y archivo de dependencias en otro hospedaje con Node.js mediante `npm ci`, `npm run build` y `npm start`. Para pasar a uso real, usa un proyecto y cuentas independientes.

En Supabase Free, enlaza el proyecto correcto con la CLI y ejecuta periódicamente `bash scripts/backup.sh /ruta/privada/de/respaldos`. El script genera un archivo con esquema, datos y roles. Guarda las copias en almacenamiento separado con acceso restringido y sigue la [guía de respaldo y restauración de Supabase](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore). Registra por separado la configuración de Auth, los orígenes autorizados y las variables de entorno, y prueba la restauración en un proyecto aislado antes de pasar a uso real. Nunca subas copias ni credenciales a GitHub.
