import {Router} from 'express';import {Prisma,PrismaClient} from '@prisma/client';import {createHash} from 'node:crypto';import {z} from 'zod';import {categories,State} from '../lib/finance';import {todayChile} from '../lib/card-ledger';
const fields=['id','userId','name','amount','date','categoryId','recurring','recurrencePaused','recurrenceResumeDate','recurrenceDay','paymentMethod','paymentDueDate','statementDate','purchaseDate','origin','reconciliationStatus','purchaseGroupId','installmentNumber','installmentCount','cardRef','importKeys','fingerprint'];
export function expenseSnapshot(row:Record<string,any>):Prisma.InputJsonObject{return Object.fromEntries(fields.map(key=>[key,row[key] instanceof Date?row[key].toISOString().slice(0,10):row[key]??(key==='importKeys'?[]:key==='recurrencePaused'?false:null)]))}
export const expenseVersion=(row:Record<string,any>)=>createHash('sha256').update(JSON.stringify(expenseSnapshot(row))).digest('hex');
function restore(snapshot:any,userId:string):Prisma.ExpenseUncheckedCreateInput{return {...snapshot,userId,recurrencePaused:snapshot.recurrencePaused??false,recurrenceResumeDate:snapshot.recurrenceResumeDate?new Date(snapshot.recurrenceResumeDate+'T12:00:00Z'):null,date:new Date(snapshot.date+'T12:00:00Z'),paymentDueDate:snapshot.paymentDueDate?new Date(snapshot.paymentDueDate+'T12:00:00Z'):null,statementDate:snapshot.statementDate?new Date(snapshot.statementDate+'T12:00:00Z'):null,purchaseDate:snapshot.purchaseDate?new Date(snapshot.purchaseDate+'T12:00:00Z'):null}}
export const bankLocked=(e:{origin:string;reconciliationStatus:string;fingerprint:string})=>e.origin==='import'||e.fingerprint.startsWith('import:')||e.origin==='quick'&&e.reconciliationStatus!=='pending';
class Conflict extends Error{}
const validDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,'Fecha inválida');
const patchSchema=z.object({version:z.string().regex(/^[a-f0-9]{64}$/),name:z.string().trim().min(1).max(100),amount:z.number().int().min(1).max(2000000000),category:z.enum(categories as [string,...string[]]),date:validDate});
const handle=(error:unknown,res:any,next:any)=>{if(error instanceof Conflict){res.status(409).json({error:error.message});return}next(error)};
export function expenseHistoryRouter(db:PrismaClient){const router=Router();
 router.get('/history',async(_req,res,next)=>{try{const changes=await db.expenseChange.findMany({where:{userId:res.locals.userId},orderBy:{createdAt:'desc'},take:30});res.json({changes:changes.map(c=>{const prior=c.before as any;return {id:c.id,expenseId:c.expenseId,action:c.action,name:prior.name,amount:prior.amount,createdAt:c.createdAt,undoneAt:c.undoneAt}})})}catch(error){next(error)}});
 router.post('/history/:id/undo',async(req,res,next)=>{try{
  const userId=res.locals.userId;await db.$transaction(async tx=>{
   const change=await tx.expenseChange.findFirst({where:{id:req.params.id,userId}});if(!change||change.undoneAt)throw new Conflict('Este cambio no está disponible para deshacer.');
   const current=await tx.expense.findFirst({where:{id:change.expenseId,userId}});
   if(change.after?(!current||expenseVersion(current)!==expenseVersion(change.after as any)):!!current)throw new Conflict('El gasto cambió después. Deshaz primero el cambio más reciente de ese gasto.');
   const before=restore(change.before,userId);
   const duplicate=await tx.expense.findFirst({where:{userId,fingerprint:before.fingerprint,id:{not:change.expenseId}}});if(duplicate)throw new Conflict('Ya existe un gasto igual. Revisa los movimientos antes de restaurar.');
   if(current){const {id,...data}=before;await tx.expense.updateMany({where:{id:change.expenseId,userId},data})}else await tx.expense.create({data:before});
   await tx.expenseChange.updateMany({where:{id:change.id,userId,undoneAt:null},data:{undoneAt:new Date()}});
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});res.json({ok:true});
 }catch(error){handle(error,res,next)}});
 router.post('/:id/recurrence',async(req,res,next)=>{try{
  const {version,paused}=z.object({version:z.string().regex(/^[a-f0-9]{64}$/),paused:z.boolean()}).parse(req.body),userId=res.locals.userId;
  await db.$transaction(async tx=>{const prior=await tx.expense.findFirst({where:{id:req.params.id,userId}});if(!prior?.recurring)throw new Conflict('No se encontró una plantilla recurrente.');if(expenseVersion(prior)!==version)throw new Conflict('El gasto cambió. Actualiza antes de modificar su programación.');if(prior.recurrencePaused===paused)return;const data={recurrencePaused:paused,...(!paused?{recurrenceResumeDate:new Date(todayChile()+'T12:00:00Z')}:{})};await tx.expense.updateMany({where:{id:prior.id,userId},data});await tx.expenseChange.create({data:{userId,expenseId:prior.id,action:paused?'pause':'resume',before:expenseSnapshot(prior),after:expenseSnapshot({...prior,...data})}})},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});res.json({ok:true});
 }catch(error){handle(error,res,next)}});
 router.get('/:id',async(req,res,next)=>{try{const row=await db.expense.findFirst({where:{id:req.params.id,userId:res.locals.userId}});if(!row){res.status(404).json({error:'Gasto no encontrado'});return}res.json({expense:{...expenseSnapshot(row),category:row.categoryId},version:expenseVersion(row),bankLocked:bankLocked(row)})}catch(error){next(error)}});
 router.patch('/:id',async(req,res,next)=>{try{
  const input=patchSchema.parse(req.body),userId=res.locals.userId;
  await db.$transaction(async tx=>{
   const prior=await tx.expense.findFirst({where:{id:req.params.id,userId}});if(!prior)throw new Conflict('Gasto no encontrado');if(expenseVersion(prior)!==input.version)throw new Conflict('El gasto cambió mientras lo editabas. Cierra y vuelve a abrir para actualizarlo.');
   const priorDate=prior.date.toISOString().slice(0,10),financial=input.amount!==prior.amount||input.date!==priorDate;
   if(bankLocked(prior)&&financial)throw new Conflict('El monto y la fecha vienen de la cartola. Deshaz el vínculo para corregir el registro manual.');
   if(prior.paymentMethod==='credit'&&input.date!==priorDate)throw new Conflict('La fecha de crédito está asociada a una cuota y cierre. Conserva esa fecha o registra nuevamente la compra.');
   const user=await tx.user.findUniqueOrThrow({where:{id:userId}}),plan=user.cashPlan as unknown as State['cashPlan'];
   if(input.date!==priorDate&&plan?.paydayExpenseIds?.includes(prior.id))throw new Conflict('Este gasto se programa al recibir el sueldo; su fecha sigue el último día hábil.');
   if(input.date!==priorDate&&prior.paymentMethod==='cash'&&plan&&((input.date<=plan.bank.asOf)!==(priorDate<=plan.bank.asOf)))throw new Conflict('Mover el gasto a través de la fecha del saldo requiere conciliar el banco para no descontarlo dos veces.');
   const fingerprint=prior.fingerprint.startsWith('import:')?prior.fingerprint:createHash('sha256').update(`${input.name.toLowerCase()}|${input.amount}|${input.date}`).digest('hex');
   const other=await tx.expense.findFirst({where:{userId,fingerprint,id:{not:prior.id}}});if(other)throw new Conflict('Ya existe un gasto con esos datos.');
   const data={name:input.name,amount:input.amount,date:new Date(input.date+'T12:00:00Z'),categoryId:input.category,fingerprint,...(prior.recurring&&input.date!==priorDate?{recurrenceDay:Number(input.date.slice(8))}:{})};
   const after={...prior,...data};if(expenseVersion(after)===expenseVersion(prior))return;
   await tx.expense.updateMany({where:{id:prior.id,userId},data});await tx.expenseChange.create({data:{userId,expenseId:prior.id,action:'edit',before:expenseSnapshot(prior),after:expenseSnapshot(after)}});
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});res.json({ok:true});
 }catch(error){handle(error,res,next)}});
 router.delete('/:id',async(req,res,next)=>{try{
  const {version}=z.object({version:z.string().regex(/^[a-f0-9]{64}$/)}).parse(req.body),userId=res.locals.userId;
  await db.$transaction(async tx=>{const prior=await tx.expense.findFirst({where:{id:req.params.id,userId}});if(!prior)throw new Conflict('Gasto no encontrado');if(expenseVersion(prior)!==version)throw new Conflict('El gasto cambió. Actualiza antes de eliminarlo.');await tx.expenseChange.create({data:{userId,expenseId:prior.id,action:'delete',before:expenseSnapshot(prior),after:Prisma.DbNull}});await tx.expense.deleteMany({where:{id:prior.id,userId}})},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});res.json({ok:true});
 }catch(error){handle(error,res,next)}});return router;
}
