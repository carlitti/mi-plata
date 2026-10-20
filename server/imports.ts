import {Router} from 'express';import {z} from 'zod';import {Prisma,PrismaClient} from '@prisma/client';import {randomUUID} from 'node:crypto';import {categories} from '../lib/finance';
import {reconciliationPreview,SavedExpense} from '../lib/reconciliation';
import {expenseSnapshot} from './expense-history';
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(d=>!isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d,'Fecha inválida');
const rowSchema=z.object({importKey:z.string().regex(/^[a-f0-9]{64}$/),name:z.string().trim().min(1).max(100),date,amount:z.number().int().min(1).max(2000000000),kind:z.enum(['income','expense']),category:z.string(),paymentMethod:z.enum(['cash','credit']).default('cash'),paymentDueDate:date.optional(),purchaseDate:date.optional(),statementDate:date.optional(),source:z.enum(['cmr','unbilled','payroll','csv']).optional(),installment:z.number().int().min(1).max(60).optional(),installments:z.number().int().min(1).max(60).optional(),cardRef:z.string().max(100).optional(),resolution:z.enum(['auto','new','link']).default('auto'),matchId:z.string().max(100).optional()}).refine(r=>r.kind==='income'?['Sueldo','Ingreso extra'].includes(r.category):categories.includes(r.category),'Categoría inválida');
export const importSchema=z.object({rows:z.array(rowSchema).min(1).max(5000),useLatestSalary:z.boolean().default(false)});
const at=(s:string)=>new Date(s+'T12:00:00Z');
const iso=(date:Date|null)=>date?.toISOString().slice(0,10);
function saved(rows:any[]):SavedExpense[]{return rows.map(e=>({...e,date:iso(e.date)!,purchaseDate:iso(e.purchaseDate),statementDate:iso(e.statementDate),paymentDueDate:iso(e.paymentDueDate)}))}
class ReviewRequired extends Error{}
export function importRouter(db:PrismaClient){const router=Router();
 router.post('/preview',async(req,res,next)=>{try{
  const {rows}=importSchema.parse(req.body),userId=res.locals.userId;
  const [expenses,cards]=await Promise.all([db.expense.findMany({where:{userId}}),db.creditCard.findMany({where:{userId}})]);
  const refs=['cmr-plan',...cards.filter(c=>/cmr|falabella/i.test(c.name)).map(c=>c.id)];
  res.json({proposals:reconciliationPreview(rows,saved(expenses),refs)});
 }catch(error){next(error)}});
 router.post('/movements',async(req,res,next)=>{try{
  const {rows,useLatestSalary}=importSchema.parse(req.body),userId:string=res.locals.userId;
  const result=await db.$transaction(async tx=>{
   const [previousIncome,previousExpense,cards]=await Promise.all([tx.income.findMany({where:{userId}}),tx.expense.findMany({where:{userId}}),tx.creditCard.findMany({where:{userId}})]);
   const refs=['cmr-plan',...cards.filter(c=>/cmr|falabella/i.test(c.name)).map(c=>c.id)],proposals=reconciliationPreview(rows,saved(previousExpense),refs);
   const seen=new Set<string>(),consumed=new Set<string>(),planned=new Set<string>(),incomes:Prisma.IncomeCreateManyInput[]=[],expenses:Prisma.ExpenseCreateManyInput[]=[];let imported=0,reconciled=0,duplicates=0;
   for(let i=0;i<rows.length;i++){
    const row=rows[i],proposal=proposals[i],key='import:'+row.importKey;
    if(seen.has(key)||proposal.status==='duplicate'){duplicates++;continue}seen.add(key);
    let matchId:string|undefined;
    if(row.resolution==='link'){
     if(!row.matchId||!proposal.candidates.some(c=>c.id===row.matchId))throw new ReviewRequired('La coincidencia cambió. Vuelve a revisar la importación.');matchId=row.matchId;
    }else if(row.resolution!=='new'){
     if(proposal.status==='review')throw new ReviewRequired('Hay coincidencias dudosas pendientes de revisar.');
     matchId=proposal.matchId;
    }
    if(matchId){
     if(consumed.has(matchId))throw new ReviewRequired('Dos movimientos intentan vincularse al mismo gasto. Revisa cada compra.');consumed.add(matchId);
     const prior=previousExpense.find(e=>e.id===matchId)!;
     const keys=[...new Set([...(prior.importKeys||[]),...(prior.fingerprint.startsWith('import:')?[prior.fingerprint.slice(7)]:[]),row.importKey])];
     // A prior unbilled file cannot downgrade an official invoice.
     const historicalUnbilled=prior.reconciliationStatus==='confirmed'&&row.source==='unbilled';
     const patch={importKeys:keys,...(historicalUnbilled?{}:{name:prior.recurring?prior.name:row.name,amount:row.amount,date:prior.recurring?prior.date:at(row.date),paymentMethod:row.paymentMethod,purchaseDate:row.purchaseDate?at(row.purchaseDate):prior.purchaseDate,statementDate:row.statementDate?at(row.statementDate):prior.statementDate,paymentDueDate:row.paymentDueDate?at(row.paymentDueDate):prior.paymentDueDate,fingerprint:key,reconciliationStatus:row.source==='unbilled'?'matched':'confirmed'})};
     await tx.expense.updateMany({where:{id:matchId,userId},data:patch});
     await tx.expenseChange.create({data:{userId,expenseId:matchId,action:'reconcile',before:expenseSnapshot(prior),after:expenseSnapshot({...prior,...patch})}});
     reconciled++;continue;
    }
    const existing=row.kind==='income'?previousIncome:previousExpense;
    if(existing.some(p=>p.fingerprint===key||(!(row.kind==='expense'&&row.resolution==='new'&&'origin' in p&&p.origin==='quick')&&p.amount===row.amount&&(row.kind==='income'&&row.category==='Sueldo'?p.date.toISOString().slice(0,7)===row.date.slice(0,7):p.date.toISOString().slice(0,10)===row.date&&p.name.toLowerCase()===row.name.toLowerCase())))){duplicates++;continue}
    const semanticKey=JSON.stringify([row.kind,row.kind==='income'&&row.category==='Sueldo'?'Sueldo':row.name.toLowerCase(),row.amount,row.kind==='income'&&row.category==='Sueldo'?row.date.slice(0,7):row.date]);
    if(planned.has(semanticKey)){duplicates++;continue}planned.add(semanticKey);
    const record={id:randomUUID(),userId,name:row.name,amount:row.amount,date:at(row.date),fingerprint:key};
    if(row.kind==='income')incomes.push({...record,category:row.category});
    else expenses.push({...record,categoryId:row.category,recurring:false,paymentMethod:row.paymentMethod,paymentDueDate:row.paymentDueDate?at(row.paymentDueDate):undefined,statementDate:row.statementDate?at(row.statementDate):undefined,purchaseDate:row.purchaseDate?at(row.purchaseDate):undefined,origin:'import',reconciliationStatus:row.source==='unbilled'?'matched':'confirmed',importKeys:[row.importKey]});
   }
   if(incomes.length)imported+=(await tx.income.createMany({data:incomes})).count;
   if(expenses.length)imported+=(await tx.expense.createMany({data:expenses})).count;
   if(useLatestSalary){const latest=rows.filter(r=>r.kind==='income'&&r.category==='Sueldo').sort((a,b)=>b.date.localeCompare(a.date))[0];if(latest)await tx.user.update({where:{id:userId},data:{salary:latest.amount}})}
   return {imported,reconciled,duplicates};
  },{maxWait:10000,timeout:30000,isolationLevel:Prisma.TransactionIsolationLevel.Serializable});res.status(201).json(result);
 }catch(error){if(error instanceof ReviewRequired){res.status(409).json({error:error.message,reviewRequired:true});return}next(error)}});return router;
}

