import {Router} from 'express';
import {PrismaClient,Prisma} from '@prisma/client';
import {createHash,randomUUID} from 'node:crypto';
import {z} from 'zod';
import {categories,Movement,State} from '../lib/finance';
import {todayChile} from '../lib/card-ledger';
import {expenseSchedule,possibleDuplicate,quickCardOptions,recurringStart} from '../lib/quick-expense';
const inputSchema=z.object({name:z.string().trim().min(1).max(80),amount:z.number().int().min(1).max(2000000000),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,'Fecha inválida'),category:z.enum(categories as [string,...string[]]),paymentMethod:z.enum(['cash','credit']),cardId:z.string().optional(),installments:z.number().int().min(1).max(60),scheduledDate:z.string().optional(),recurring:z.boolean().default(false),confirmDuplicate:z.boolean().default(false)});
export function quickExpenseRouter(db:PrismaClient){const router=Router();
 router.post('/',async(req,res,next)=>{try{
  const request=inputSchema.parse(req.body),userId=res.locals.userId;
  if(!request.recurring&&request.date>todayChile())throw Error('Registra un gasto ya realizado');
  const movements=await db.$transaction(async tx=>{
   const user=await tx.user.findUniqueOrThrow({where:{id:userId},include:{cards:true}}),plan=user.cashPlan as unknown as State['cashPlan'];
   const card=quickCardOptions({cards:user.cards,cashPlan:plan}).find(c=>c.id===request.cardId);
   const input={...request,date:recurringStart(request,plan,todayChile(),card)};
   if(request.recurring&&input.date!==request.date&&request.scheduledDate!==input.date){res.status(409).json({error:"Ese cobro corresponde a una fecha pasada o incluida en tu saldo. Actualiza el formulario para programar el próximo cobro: "+input.date});return undefined}
   const rows=expenseSchedule(input,card);
   if(input.paymentMethod==='cash'&&plan&&input.date<=plan.bank.asOf)throw Error('Ese gasto puede estar incluido en tu saldo bancario. Regístralo mediante la revisión de importación para conciliarlo.');
   if(input.paymentMethod==='credit'&&plan&&rows.some(r=>r.statementDate!<=plan.cycle.closingDate))throw Error('Esa compra corresponde a un cierre ya cargado. Revísala en Importación para no contarla dos veces.');
   const existing=await tx.expense.findMany({where:{userId,OR:[{date:new Date(input.date+'T12:00:00Z')},{purchaseDate:new Date(input.date+'T12:00:00Z')}]}});
   if(!input.confirmDuplicate&&possibleDuplicate(input,existing.map(e=>({name:e.name,amount:e.amount,kind:'expense' as const,date:e.date.toISOString().slice(0,10),purchaseDate:e.purchaseDate?.toISOString().slice(0,10)}))))return null;
   const result:Movement[]=[],purchaseGroupId=randomUUID();
   for(const [index,row] of rows.entries()){const metadata={recurrenceDay:request.recurring?Number(request.date.slice(8)):null,origin:'quick',reconciliationStatus:'pending',purchaseGroupId,installmentNumber:index+1,installmentCount:rows.length,cardRef:input.paymentMethod==='credit'?input.cardId:undefined};const id=randomUUID(),fingerprint=createHash('sha256').update(`${row.name.trim().toLowerCase()}|${row.amount}|${row.date}`).digest('hex');
    await tx.expense.create({data:{id,userId,name:row.name,amount:row.amount,date:new Date(row.date+'T12:00:00Z'),categoryId:row.category,recurring:row.recurring,paymentMethod:row.paymentMethod,purchaseDate:row.purchaseDate?new Date(row.purchaseDate+'T12:00:00Z'):undefined,statementDate:row.statementDate?new Date(row.statementDate+'T12:00:00Z'):undefined,paymentDueDate:row.paymentDueDate?new Date(row.paymentDueDate+'T12:00:00Z'):undefined,fingerprint,...metadata}});result.push({...row,id,...metadata});
   }return result;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  if(movements===undefined)return;
  if(!movements){res.status(409).json({error:'Encontramos un gasto parecido para esa fecha. Revisa si ya lo importaste.',possibleDuplicate:true});return}
  res.status(201).json({movements});
 }catch(error){next(error)}});return router;
}

