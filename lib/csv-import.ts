import {categories,classify} from './finance';import {BankRow} from './reconciliation';
const dateValue=(value:unknown)=>value instanceof Date?value.toISOString().slice(0,10):String(value||'');
const validDate=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&!isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
export async function csvReview(raw:Record<string,unknown>[],hash:(text:string)=>Promise<string>){
 const rows:BankRow[]=[],seen=new Set<string>();let skipped=0;
 if(raw.length>5000)throw Error('Importa hasta 5.000 filas por archivo');
 for(const row of raw){
  const date=dateValue(row.fecha),name=String(row.descripcion||'').trim(),amount=Number(row.monto),kind=row.tipo==='income'?'income':'expense';
  if(!validDate(date)||!name||name.length>100||!Number.isSafeInteger(amount)||amount<=0||amount>2000000000){skipped++;continue}
  const method=String(row.medio_pago||'cash').toLowerCase(),paymentMethod=['credit','credito','crédito'].includes(method)?'credit' as const:'cash' as const;
  const optionalDate=(value:unknown)=>value?dateValue(value):undefined;
  const purchaseDate=optionalDate(row.fecha_compra),statementDate=optionalDate(row.fecha_cierre),paymentDueDate=optionalDate(row.fecha_pago);
  if([purchaseDate,statementDate,paymentDueDate].some(d=>d&&!validDate(d))){skipped++;continue}
  const installment=row.cuota?Number(row.cuota):undefined,installments=row.cuotas?Number(row.cuotas):undefined;
  if([installment,installments].some(n=>n!==undefined&&(!Number.isInteger(n)||n<1||n>60))||(installment&&installments&&installment>installments)){skipped++;continue}
  const importKey=await hash(JSON.stringify(['csv-v2',name.toLowerCase(),amount,date,kind,paymentMethod,purchaseDate,statementDate,installment,installments]));
  if(seen.has(importKey)){skipped++;continue}seen.add(importKey);
  rows.push({importKey,name,amount,date,kind,category:kind==='income'?(row.categoria==='Ingreso extra'?'Ingreso extra':'Sueldo'):categories.includes(String(row.categoria))?String(row.categoria):classify(name),paymentMethod,purchaseDate,statementDate,paymentDueDate,installment,installments,source:'csv'});
 }return {rows,skipped};
}
