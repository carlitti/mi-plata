export type BankRow={importKey:string;name:string;amount:number;date:string;kind:'income'|'expense';category:string;paymentMethod?:'cash'|'credit';statementDate?:string;paymentDueDate?:string;purchaseDate?:string;installment?:number;installments?:number;source?:'cmr'|'unbilled'|'payroll'|'csv';cardRef?:string;resolution?:'auto'|'new'|'link';matchId?:string};
export type SavedExpense={id:string;name:string;amount:number;date:string;purchaseDate?:string;statementDate?:string;paymentDueDate?:string;paymentMethod:string;fingerprint:string;origin?:string;reconciliationStatus?:string;installmentNumber?:number|null;installmentCount?:number|null;cardRef?:string|null;importKeys?:string[]};
export type Proposal={importKey:string;status:'new'|'duplicate'|'auto'|'review';matchId?:string;candidates:{id:string;name:string;amount:number;date:string;status:string}[]};
export const normalizeMerchant=(value:string)=>value.replace(/ · (?:CMR \d+\/\d+.*|cuota \d+\/\d+)$/i,'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const distance=(a:string,b:string)=>Math.abs(Date.parse(a+'T12:00:00Z')-Date.parse(b+'T12:00:00Z'))/86400000;
export function reconciliationPreview(rows:BankRow[],expenses:SavedExpense[],cmrRefs:string[]=[]):Proposal[]{
 const seen=new Set<string>();
 const proposals=rows.map(row=>{
  if(seen.has(row.importKey)||expenses.some(e=>e.fingerprint==='import:'+row.importKey||e.importKeys?.includes(row.importKey))){seen.add(row.importKey);return {importKey:row.importKey,status:'duplicate' as const,candidates:[]}}
  seen.add(row.importKey);
  if(row.kind!=='expense')return {importKey:row.importKey,status:'new' as const,candidates:[]};
  const name=normalizeMerchant(row.name),date=row.purchaseDate||row.date;
  const matches=expenses.filter(e=>{
   if(e.origin!=='quick'||e.paymentMethod!==(row.paymentMethod||'cash'))return false;
   if(row.cardRef&&e.cardRef!==row.cardRef)return false;
   if((row.source==='cmr'||row.source==='unbilled')&&e.cardRef&&!cmrRefs.includes(e.cardRef))return false;
   if(row.statementDate&&e.statementDate&&row.statementDate!==e.statementDate)return false;
   if(row.installment&&e.installmentNumber&&row.installment!==e.installmentNumber)return false;
   const other=normalizeMerchant(e.name),similar=name===other||(Math.min(name.length,other.length)>=5&&(name.includes(other)||other.includes(name)));
   const samePurchase=distance(date,e.purchaseDate||e.date)<=3;
   const closeAmountAndDate=e.amount===row.amount&&distance(date,e.purchaseDate||e.date)<=1;
   return (similar||closeAmountAndDate)&&samePurchase&&Math.abs(e.amount-row.amount)<=Math.max(5000,Math.round(row.amount*.1));
  });
  const candidates=matches.map(e=>({id:e.id,name:e.name,amount:e.amount,date:e.purchaseDate||e.date,status:e.reconciliationStatus||'pending'}));
  const cardKnown=(row.paymentMethod||'cash')==='cash'||!!row.cardRef||row.source==='cmr'||row.source==='unbilled';
  const exact=matches.filter(e=>cardKnown&&(!row.installments||!e.installmentCount||row.installments===e.installmentCount)&&e.amount===row.amount&&normalizeMerchant(e.name)===name&&(e.purchaseDate||e.date)===date&&(!e.installmentCount||e.installmentCount===1||!!row.statementDate||!!row.installment));
  return {importKey:row.importKey,status:matches.length===0?'new' as const:matches.length===1&&exact.length===1?'auto' as const:'review' as const,matchId:matches.length===1&&exact.length===1?exact[0].id:undefined,candidates};
 });
 // Never consume one manual record for two bank rows, even when both look exact.
 const appearances=new Map<string,number>();for(const p of proposals)for(const c of p.candidates)appearances.set(c.id,(appearances.get(c.id)||0)+1);
 return proposals.map(p=>p.status==='auto'&&appearances.get(p.matchId!)!==1?{...p,status:'review',matchId:undefined}:p);
}
