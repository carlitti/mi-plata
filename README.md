# Mi Plata

Aplicación personal en español y CLP. Next.js + TypeScript + TailwindCSS y Recharts; API Node.js/Express con PostgreSQL, Prisma y JWT en cookie HttpOnly.

Para activar tu usuario con una base online gratuita, sigue primero [Conectar tu cuenta](CONECTAR-TU-CUENTA.md).

## Dos modos

- **Demo:** funciona sin servidor. Incluye datos ficticios de mayo a octubre de 2026 y persistencia en localStorage. La publicación en Sites corresponde a este modo. No hay conexión a bancos ni transferencias reales.
- **Cuenta conectada:** configurar `NEXT_PUBLIC_API_URL`, desplegar la API y PostgreSQL. El usuario registra/inicia sesión desde su perfil. Los movimientos van por REST; sueldo, distribución, metas, tarjetas y presupuestos se sincronizan con la API. Las cuentas nuevas empiezan vacías con una meta bicicleta editable. La sesión se recupera al recargar, el nombre del perfil es editable y los datos conectados no se guardan en el cache local de la demo.

## Instalación

Requisitos: Node.js 22+, npm, Docker para la base local (o una instancia PostgreSQL 16+).

```bash
npm ci
cp .env.example .env
docker compose up -d
npm run db:generate
npm run db:push
npm run db:seed
npm run server
```

En otra terminal:

```bash
npm run dev
```

Abre `http://localhost:3000`. La API escucha en `127.0.0.1:4000`. Usa localhost en ambas URL de la configuración local. En PowerShell usa `Copy-Item .env.example .env`. Define un `JWT_SECRET` aleatorio de al menos 32 caracteres y una `SEED_PASSWORD` propia de al menos 12. El seed crea `demo@miplata.cl`, sin publicar una contraseña fija. El seed es idempotente y no reinicia cuentas existentes.

Para una demo sin backend, no definas `NEXT_PUBLIC_API_URL` y ejecuta `npm run dev`. La variable del frontend se incorpora durante la compilación: recompila después de cambiarla.

## Arquitectura

```text
app/                 App Router, página, metadatos, estilos responsive
components/          Panel y módulos React; compras y cuotas
lib/finance.ts       Tipos, datos demo, distribución, totales y proyecciones
server/index.ts      API REST, autenticación, autorización y tareas
prisma/schema.prisma Modelo PostgreSQL y relaciones
prisma/seed.ts       Datos de prueba idempotentes
public/              PWA, service worker, iconos y CSV de ejemplo
tests/               Pruebas de reglas y cálculos
docker-compose.yml   PostgreSQL local con volumen persistente
```

Tablas: users, categories, incomes, expenses, credit_cards, card_transactions, savings_goals, savings_contributions, budgets, notifications push_subscriptions y debt_snapshots. Importes enteros en CLP; fechas financieras sin hora. Índices por usuario/fecha y huellas únicas por usuario evitan duplicados. Las relaciones eliminan registros dependientes al borrar la cuenta desde administración.

## Regla 50-30-20 personalizable

El sueldo base se distribuye entre necesidades, gastos personales y ahorro; los porcentajes deben sumar 100. El porcentaje automático para **comprar bicicleta** se aplica al sueldo y forma parte del ahorro, nunca se descuenta dos veces. No puede superar el porcentaje reservado a ahorro. Ejemplo: sueldo $1.800.000, ahorro 20% ($360.000), bicicleta 10% del sueldo ($180.000), otras metas $180.000. El dashboard destaca el aporte a la bicicleta en pesos y como porcentaje del ahorro.

Al registrar un ingreso de categoría Sueldo, se reserva su aporte a la meta principal. En PostgreSQL, ingreso y aporte se crean en una transacción serializable. Se registra una contribución única por ingreso y meta. “Agregar ahorro” declara dinero que ya reservaste: no es una transferencia bancaria.

Saldo disponible = ingresos del mes − gastos al contado registrados − ahorro planificado del sueldo base. El ahorro acumulado suma los saldos de todas las metas. Las compras a crédito se organizan en su módulo y no se descuentan del saldo de caja para evitar tratar deuda nueva como pago al contado. Registra el pago real de tarjeta como gasto cuando ocurra. El cupo utilizado inicial es un saldo declarado; solo las compras con desglose permiten proyectar cuotas. El estado de cuenta real del banco prevalece.

## API REST

Todos los endpoints `/api` requieren JWT excepto auth. Login/registro establecen cookie HttpOnly, SameSite=Lax y Secure en producción. El frontend envía `credentials: include`. Las rutas verifican la propiedad mediante `userId`; ningún ID aportado por el cliente otorga acceso a otra cuenta.

| Método | Ruta | Operación |
|---|---|---|
| GET | /health | Estado del proceso |
| POST | /api/auth/register | `{name,email,password}` |
| POST | /api/auth/login | `{email,password}` |
| POST | /api/auth/logout | Eliminar cookie |
| GET | /api/me | Usuario autenticado |
| PATCH | /api/me | Cambiar nombre del perfil |
| GET | /api/state | Estado del usuario |
| PUT | /api/state | Sincronizar configuración, metas, tarjetas y presupuestos |
| GET/POST | /api/incomes | Historial / crear ingreso |
| GET/POST | /api/expenses | Historial / crear gasto |
| POST | /api/quick-expenses | Compra rápida: `{name,amount,date,category,paymentMethod,cardId?,installments,confirmDuplicate?}`; devuelve `{movements}` |
| POST | /api/imports/preview | `{rows}`; propone nuevos, ya importados y vínculos claros o dudosos con gastos rápidos |
| POST | /api/imports/movements | `{rows,useLatestSalary?}`; importa y concilia en una transacción; devuelve `{imported,reconciled,duplicates}` |
| GET/PATCH/DELETE | /api/expense-tools/:id | Consultar con versión, editar `{version,name,amount,category,date}` o eliminar `{version}` con historial recuperable |
| GET | /api/expense-tools/history | Últimos 30 cambios del usuario, sin exponer las instantáneas internas |
| POST | /api/expense-tools/history/:id/undo | Restaurar la versión anterior o recuperar el gasto eliminado |
| POST | /api/expense-tools/:id/recurrence | `{version,paused}`; pausar/reactivar la programación con historial |
| DELETE | /api/incomes/:id | Eliminar ingreso |
| DELETE | /api/expenses/:id | Eliminar gasto |
| GET/POST | /api/goals | Consultar / crear meta |
| POST | /api/goals/:id/contributions | `{amount}` |
| GET/POST | /api/cards | Consultar / crear tarjeta |
| POST | /api/cards/:id/transactions | `{name,amount,date,installments}` |
| GET | /api/cards/:id/statement | Próximo cierre, cuotas y monto registrado |
| GET/PUT | /api/budgets | Presupuestos por categoría |
| PUT | /api/settings | `{salary,rule:[50,30,20],auto:10}` |
| GET | /api/reports?month=2026-10 | Totales calculados |
| GET | /api/notifications | Avisos persistidos |
| GET | /api/push/key | Clave VAPID pública |
| POST | /api/push/subscribe | Suscripción Web Push |

Ejemplo de movimiento: `{name:"Supermercado",amount:45000,date:"2026-10-19",category:"Alimentación",recurring:false}`. Los ingresos usan categorías `Sueldo` o `Ingreso extra`. Respuestas: 201 creado, 204 eliminado, 400 validación, 401 sesión ausente, 403 origen no autorizado, 409 duplicado. Las contraseñas se almacenan como hash bcrypt con costo 12; el JWT vence en siete días. No se guardan PAN, CVV ni credenciales bancarias.

## Módulos

**Gastos fijos y suscripciones:** en Gastos, muestra las plantillas activas y pausadas, el total mensual activo, su proyección a doce meses y las suscripciones incluidas en ese total. Los filtros separan todos, activos, pausados y suscripciones. Permite editar mediante el editor existente y pausar o reactivar solo la programación de Mi Plata. La pausa conserva todos los gastos ya registrados o programados y las deudas existentes; no cancela contratos con comercios. Las nuevas proyecciones y la tarea recurrente excluyen plantillas pausadas. Reactivar establece `recurrenceResumeDate` en la fecha actual de Chile y omite vencimientos anteriores: no se generan cargos atrasados de meses pausados. El historial permite deshacer las acciones de pausa y reactivación, sin borrar ocurrencias ya creadas. Las instantáneas anteriores a esta migración se interpretan con la programación activa, para conservar la compatibilidad del historial existente. Los costes anuales son una proyección al importe actual, no pagos reales.

El botón **Agregar gasto fijo** abre un formulario específico con monto mensual, categoría, primera fecha y medio de pago. Permite fechas futuras; en crédito requiere una tarjeta y un pago por cobro mensual, sin mezclar recurrencia con cuotas de una compra. La primera ocurrencia es también la plantilla, de modo que no se suma dos veces. Las fechas 29–31 se ajustan al último día de meses cortos. Los nuevos registros generados a partir de estas plantillas conservan su origen manual y pueden conciliarse con la cartola. Confirmar la primera ocurrencia conserva el día y descripción de la plantilla para no desplazar los futuros cobros al día de facturación.

Si la fecha de referencia de un gasto fijo ya pasó o pertenece al saldo/cierre importado, se propone el próximo cobro mensual seguro y se muestra antes de guardar. La API verifica `scheduledDate` contra su cálculo para no mover fechas sin que el formulario lo indique. Esto no importa ni vuelve a descontar cobros históricos. `recurrenceDay` conserva el día elegido incluso al comenzar en un mes corto; programar el día 31 en febrero no convierte las próximas mensualidades al día 28. Los gastos rápidos no recurrentes mantienen la protección original contra duplicar movimientos incluidos en el saldo.

**Editar y deshacer:** en Gastos, cada fila tiene un lápiz para corregir descripción, categoría y, en registros manuales pendientes, monto y fecha de efectivo. Las fechas de crédito siguen asociadas a la cuota; los importes y fechas confirmados por cartola se conservan. La edición de una cuota afecta solo ese registro; no redistribuye toda la compra. En plantillas recurrentes, las nuevas ocurrencias usan la plantilla actualizada; las ocurrencias existentes no se reescriben.

«Cambios recientes · Deshacer» guarda las próximas ediciones, eliminaciones desde la interfaz y vinculaciones con cartola. PostgreSQL conserva las instantáneas anteriores y posteriores en `expense_changes`; cada operación y su historial se guardan en la misma transacción. La comprobación de versión evita sobrescribir otra edición. Deshacer exige que el gasto siga en la versión posterior esperada; primero deben deshacerse los cambios posteriores de ese registro. Recuperar conserva el identificador, fechas de crédito, categoría y claves de importación. Deshacer un vínculo restaura la versión manual previa y permite volver a importar la cartola para elegir correctamente. No modifica saldos bancarios, facturas oficiales ni transferencias. Los cambios anteriores a esta función no tienen instantánea recuperable. El historial de la demo dura la sesión de la página; las cuentas conectadas lo conservan en la base. El endpoint antiguo de eliminación directa no genera historial; la interfaz usa exclusivamente `/api/expense-tools` para eliminar gastos recuperables.

**Gasto rápido:** botón flotante permanente y acceso desde Agregar gasto. Sugiere categoría, permite débito/efectivo o tarjeta y muestra las fechas estimadas de cierre y pago. El monto ingresado es el total de la compra: se distribuye en hasta 60 cuotas mensuales conservando todos los pesos. No incluye intereses ni comisiones ni modifica el cupo bancario. Las cuotas se guardan en una transacción de PostgreSQL, bajo el usuario autenticado, y se incorporan al plan por su fecha de vencimiento. Detecta posibles duplicados por comercio, fecha y monto total o mensual; los duplicados exactos siguen bloqueados por la base. Las compras de cierres ya cargados y los gastos anteriores al saldo bancario se derivan a la revisión de importación para conciliar su inclusión. El formulario no ejecuta pagos ni transferencias.

**Conciliación con cartolas:** los nuevos gastos rápidos llevan origen, grupo de compra, tarjeta, número de cuota y estado `pending`. La importación preparada de CMR y la carga CSV/Excel pasan por una revisión antes de guardar. Coincidencias únicas de comercio normalizado, importe, fecha original, tarjeta conocida y cuota/cierre se proponen para vincular. Variaciones moderadas de monto o fecha, nombres bancarios distintos y candidatos múltiples requieren decisión. La opción «Es otra compra» permite mantener ambas compras. El servidor vuelve a calcular las coincidencias y rechaza vínculos ajenos, ambiguos o reutilizados en dos filas.

Vincular actualiza el gasto existente con el monto y fechas importados, conserva su categoría y las cuotas futuras restantes, y guarda todas sus claves de importación para que repetir un archivo no lo duplique. `matched` indica vínculo a movimientos no facturados; `confirmed`, vínculo a cartola/factura. Reabrir un archivo no facturado anterior no degrada una confirmación oficial. Las diferencias en el número de cuotas requieren revisar la planificación restante. Los registros anteriores a esta función mantienen su origen histórico: no se les atribuye automáticamente un origen manual desconocido. Una compra con datos muy distintos puede no ser reconocida; revisa los movimientos marcados como nuevos.

CSV/Excel admite `medio_pago` (`cash` o `credit`, por defecto cash), `fecha_compra`, `fecha_cierre`, `fecha_pago`, `cuota` y `cuotas`, además de las columnas básicas. En archivos bancarios el monto es el importe mensual de la fila, no el precio total de una compra en cuotas. Una tarjeta sin identificar requiere decisión para vincular crédito. La demo aplica la conciliación en el navegador; las cuentas conectadas la guardan en PostgreSQL. Aplica todas las migraciones con `prisma migrate deploy` al desplegar.

Resumen, ingresos, gastos buscables y filtrables, importación CSV/XLS/XLSX de hasta 5 MB, tarjetas y cuotas, metas, bicicleta, presupuestos con semáforo, calendario, reportes, configuración, tema claro/oscuro y PWA. Los datos y formularios de la demo se guardan en el navegador. Las fotos de metas se incorporan mediante URL HTTPS.

CSV: `fecha,descripcion,monto,categoria,tipo`; fecha ISO `YYYY-MM-DD`, monto positivo sin separadores; `tipo` es `income` o `expense` (por defecto expense). Categoría opcional con clasificación por palabras de comercios; filas inválidas o duplicadas se omiten. La exportación descarga CSV del mes seleccionado. El gráfico mensual muestra seis meses; trimestral agrega tres meses y anual agrega los movimientos del año seleccionado.

Predicción de gasto/ahorro: promedio móvil de tres meses. Proyección de bicicleta: saldo faltante / aporte mensual, redondeado hacia arriba; recomendación semanal/mensual según días disponibles. Sin interés ni inflación. Salud financiera: 100 menos carga de gastos (hasta 60 puntos por relación gastos/ingresos) y utilización de cupo (hasta 30 puntos); limitado a 0–100. Son indicadores descriptivos, no un modelo crediticio. El asistente es un motor de reglas local, sin envío de datos a un LLM.

## PWA y automatizaciones

Manifest e iconos PNG para Android/iPhone, service worker con soporte offline y Web Push. En Android, instalar desde el navegador; en iPhone, Safari → Compartir → Agregar a inicio. Push requiere HTTPS, permiso del usuario, backend y claves VAPID. La demo no envía push desde un servidor; los avisos internos funcionan sin conexión.

Genera claves VAPID con `npx web-push generate-vapid-keys` y configura `.env`. Programa diariamente, en el servidor:

```bash
npx tsx server/index.ts --jobs
```

La tarea genera gastos recurrentes vencidos del mes con protección de duplicados y envía un recordatorio general a suscriptores. No hace pagos. Configura el scheduler en la zona America/Santiago. Las tarjetas generan avisos de cupo al cruzar 50/75/90% mediante el endpoint de compras.

## Pruebas y despliegue

En **Mi disponible**, el simulador permite comparar un sueldo líquido y saldo hipotéticos, además del porcentaje de ahorro. Dejar los montos vacíos utiliza los valores guardados; la comparación no modifica ingresos, saldo bancario ni configuración. Las reservas ya ahorradas permanecen protegidas.

La proyección de CMR utiliza el valor mensual de cada cuota. También incorpora las cuotas pendientes del último estado anterior que no aparezcan ya en los movimientos no facturados, sin repetir compras finalizadas. Estas continuaciones se muestran separadas y son provisionales: el monto oficial del nuevo estado de cuenta tiene prioridad, y deben verificarse anticipos, devoluciones o cambios del banco.

```bash
npm run test
npm run typecheck
npm run build
```

Next exporta `out/`; sirve este directorio con hosting estático (Sites, CDN o Nginx). La API se despliega en un servicio Node.js independiente, con `npm ci`, `npm run db:generate` y `npm run server`. En contenedores define `HOST=0.0.0.0` y el puerto esperado por el proveedor. Usa un proxy HTTPS con frontend y API en el mismo sitio y enrutamiento de `/api` a Node; `NEXT_PUBLIC_API_URL` debe contener el origen HTTPS del frontend. Así la cookie SameSite funciona sin cookies entre sitios. No publiques PostgreSQL en Internet.

Para producción configura una base administrada, credenciales diferentes de las de desarrollo, `NODE_ENV=production`, `FRONTEND_ORIGIN` exacto y secretos mediante el gestor del proveedor. Aplica el esquema con `prisma migrate deploy` usando la migración incluida. `db:push` se reserva al desarrollo. Programa copias de seguridad y tareas recurrentes. El seed es opcional y está pensado para entornos de prueba.

## Límites de esta entrega y verificación

Compilación estática, TypeScript, validación Prisma y pruebas de cálculo verificadas localmente. Revisión visual del dashboard y flujo de distribución realizada en navegador. La conexión con PostgreSQL de Neon ya fue verificada con cuentas temporales: registro, login, perfil, persistencia, aporte automático, prevención de duplicados y aislamiento entre usuarios. Las dos cuentas de prueba fueron eliminadas. El envío Web Push sigue pendiente de configurar y probar. La publicación privada aloja únicamente el frontend demo.

El reporte distingue flujos, ahorro potencial, aportes reales acumulados e historial mensual de deuda. Los saldos de deuda se conservan desde que abres tu cuenta; no se inventan puntos para meses sin registros. La eliminación de ingresos no revierte ahorros ya reservados: corrige la meta manualmente si corresponde. Las fechas de facturación están limitadas a días 1–28 para evitar vencimientos inexistentes. No incluye integración bancaria, cobros, recuperación de contraseña, verificación de correo ni auditoría externa de seguridad.
