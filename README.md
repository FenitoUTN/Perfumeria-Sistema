# Sistema Perfumes

Aplicación local para una persona que vende perfumes y lleva sus tarjetas de cobro. Requiere Node.js 24 o posterior.

- **Uso diario.** Ejecutá `npm start` y abrí [http://127.0.0.1:4174](http://127.0.0.1:4174). La primera vez creás la cuenta de administración. SQLite guarda la cuenta y los movimientos en `data/perfumeria.sqlite`.
- **Demostración.** Ejecutá `npm run demo` y abrí [http://127.0.0.1:4173](http://127.0.0.1:4173). El botón de acceso abre una sesión de prueba. Los datos de demostración se reinician al detener el proceso.
- **Tarjetas.** Abrí la tarjeta desde Ventas o Cobros. Usá **Imprimir / PDF** para imprimirla o guardar un PDF desde el navegador. **Preparar WhatsApp** abre un borrador cuando el cliente tiene un teléfono válido.
- **Clientes.** Guardá el teléfono, WhatsApp, correo, zona, dirección y referencia de entrega en la ficha. Los campos completados aparecen en las tarjetas del cliente. Desde la tarjeta podés preparar un recordatorio, un estado de cuenta, una confirmación de abono o un mensaje libre y revisar el texto antes de enviarlo.
- **Primera venta.** Al crear el cliente podés elegir **Guardar y seguir a la venta**. El cliente queda seleccionado. Agregá el perfume y elegí si se paga a cuotas o de contado. El sistema calcula las cuotas automáticamente y **Guardar y ver tarjeta** crea y abre la tarjeta de cobro.
- **Seguimiento.** En cada tarjeta podés marcar o quitar las alertas **Sin respuesta** y **Atrasos frecuentes**, y agregar notas internas con fecha. El seguimiento queda en el panel y no se incluye en el PDF ni en los mensajes de WhatsApp.

## Desarrollo en Vercel

El proyecto sirve los archivos de `public` y una función Node para la API. El esquema privado de PostgreSQL está en `supabase/migrations`. Aplicalo a la base del entorno y configurá `PANEL_DATABASE_URL` con la conexión TLS del rol de aplicación. Guardá la conexión como variable sensible de Vercel. El cliente verifica el certificado y el nombre del servidor con el [certificado público de Supabase](https://supabase.com/docs/guides/platform/ssl-enforcement).

En una vista previa protegida con base dedicada para pruebas, `PANEL_DEV_DEMO=1` habilita el acceso de demostración y carga datos ficticios una sola vez. Los movimientos de prueba persisten entre sesiones. Para crear una cuenta en una instalación Vercel sin datos de ejemplo, configurá `PANEL_SETUP_CODE` como variable sensible y usá el código en el primer acceso. El registro inicial solo admite una cuenta.

Para actualizar una base existente, aplicá las migraciones pendientes en orden antes de publicar el código. `datos_de_contacto_cliente` agrega los campos de contacto y entrega. `seguimiento_y_notas_de_tarjeta` habilita alertas y notas internas. SQLite local aplica sus ajustes al iniciar.

## Diseño

La [demo de OPERATE](https://mita-core.github.io/operate/) usa navegación colapsable, filtros que actualizan la tabla y un panel contextual que queda a mano mientras cambia la selección. La [presentación en Dribbble](https://dribbble.com/shots/27620569-OPERATE-SAAS-AI-teams-running-dashboard-analytics) muestra un fondo oscuro con superficies discretas y reserva el color para estados y acciones.

El panel de Perfumería adopta las tres zonas con navegación, cobros y detalle de la cuota. Usa una base casi negra, superficies en grafito y botones principales en blanco. Los acentos de estado distinguen vencimientos, cuotas para hoy y pagos aplicados. La escala tipográfica distingue montos, títulos, etiquetas y texto de apoyo. Los controles tienen foco visible y las animaciones respetan la preferencia de movimiento reducido. En pantallas estrechas, el menú y el detalle se abren como paneles superpuestos.
