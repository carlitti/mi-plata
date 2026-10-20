# Publicar Mi Plata en Render

Este proyecto sirve el frontend exportado y la API en el mismo servicio Node. Render proporciona HTTPS para su URL `onrender.com`. La base sigue siendo PostgreSQL en Neon. Los usuarios y gastos guardados permanecen en esa base; no se usa el seed de demostración.

1. Crea un repositorio **privado** en GitHub y sube el contenido de la carpeta preparada `mi-plata-render`. Los archivos `package.json` y `render.yaml` deben quedar en la raíz del repositorio.
2. En Render abre **New → Blueprint**, conecta ese repositorio privado y selecciona `render.yaml`.
3. En el campo secreto `DATABASE_URL`, coloca directamente en Render la conexión de tu proyecto Neon, con TLS. No la pegues en el chat ni la subas a GitHub. Render generará una clave JWT nueva. Tu contraseña de Mi Plata sigue funcionando; volverás a iniciar sesión en el nuevo dominio.
4. Confirma el servicio **Free** y despliega. El build instala dependencias, genera Prisma y compila Next. El arranque aplica las migraciones pendientes y sirve la web y la API juntas.
5. Abre la URL HTTPS que indique Render. Comprueba `/health`, inicia sesión con tu cuenta existente y revisa que aparezcan tus datos. En el teléfono abre esa misma dirección, inicia sesión y agrega el sitio a la pantalla de inicio.

No subas `.env`, `.env.local`, estados de cuenta, liquidaciones, carpetas `work`, archivos privados de revisión ni credenciales. El paquete preparado usa una lista explícita de archivos de código y excluye esos elementos. La importación de PDF preparados en el computador continúa siendo local; la ruta privada de revisión está desactivada en producción. La importación CSV/Excel continúa disponible.

`RENDER_EXTERNAL_URL` se usa tanto al compilar el frontend como al configurar el origen autorizado de la API. `HOST=0.0.0.0` permite recibir tráfico del proxy de Render; el puerto se toma de `PORT`. Las cookies de sesión usan Secure y HttpOnly en producción. Las respuestas de API no se almacenan en caché. La carpeta `out` es la única que se sirve públicamente. Los archivos del servidor y las variables secretas no se sirven como estáticos.

El plan Free se suspende tras inactividad; la primera carga puede tardar. Los datos persisten en Neon. Este despliegue no activa notificaciones push ni tareas de recordatorio: requieren claves VAPID y programación independiente. Los gastos recurrentes se actualizan al cargar la cuenta.

La configuración preparada usa la dirección `onrender.com`. Antes de adoptar un dominio propio, ajusta el origen autorizado y la dirección de API en la configuración y recompila para ese dominio. No edites `JWT_SECRET` sin necesidad: su rotación cierra sesiones existentes.

Referencias oficiales: [servicios web](https://render.com/docs/web-services), [variables predeterminadas](https://render.com/docs/environment-variables), [Blueprints](https://render.com/docs/blueprint-spec), [plan gratuito](https://render.com/docs/free).
