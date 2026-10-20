import {Movement,State} from './finance';
import {creditBillingDates,recurringDate} from './billing';
export type QuickExpenseInput={name:string;amount:number;date:string;category:string;paymentMethod:'cash'|'credit';cardId?:string;installments:number;recurring?:boolean};
export function recurringStart(input:QuickExpenseInput,plan:State['cashPlan'],today:string,card?:{closing:number;due:number}){
 if(!input.recurring||!/^\d{4}-\d{2}-\d{2}$/.test(input.date))return input.date;
 const anchor=Number(input.date.slice(8));let month=[input.date.slice(0,7),today.slice(0,7),...(plan?[input.paymentMethod==='cash'?plan.bank.asOf.slice(0,7):plan.cycle.closingDate.slice(0,7)]:[])].sort().at(-1)!;
 for(let i=0;i<24;i++){
  const date=recurringDate(month,anchor),alreadyIncluded=plan&&(input.paymentMethod==='cash'?date<=plan.bank.asOf:card&&creditBillingDates(date,card.closing,card.due).statementDate<=plan.cycle.closingDate);
  if(date>=today&&date>=input.date&&!alreadyIncluded)return date;
  const [y,m]=month.split('-').map(Number);month=new Date(Date.UTC(y,m,1,12)).toISOString().slice(0,7);
 }throw Error('No se pudo calcular el próximo cobro. Revisa la fecha y el saldo configurado.');
}
export function quickCardOptions(data:Pick<State,'cards'|'cashPlan'>){
 const cards=data.cards.map(c=>({id:c.id,name:c.name,closing:c.closing,due:c.due}));
 if(data.cashPlan&&!cards.some(c=>/cmr|falabella/i.test(c.name)))cards.unshift({id:'cmr-plan',name:'CMR Falabella',closing:Number(data.cashPlan.cycle.closingDate.slice(8)),due:Number(data.cashPlan.cycle.dueDate.slice(8))});
 return cards;
}
export function expenseSchedule(input:QuickExpenseInput,card?:{closing:number;due:number}):Omit<Movement,'id'>[]{
 const credit=input.paymentMethod==='credit',count=credit?input.installments:1;
 if(!Number.isSafeInteger(input.amount)||input.amount<1||input.amount>2000000000||!Number.isInteger(count)||count<1||count>60||count>input.amount)throw Error('Monto o cuotas inválidos');
 if(input.recurring&&count!==1)throw Error('Un gasto fijo mensual no puede ser una compra en varias cuotas');
 if(credit&&!card)throw Error('Selecciona una tarjeta');
 const first=credit?creditBillingDates(input.date,card!.closing,card!.due):null;
 return Array.from({length:count},(_,i)=>{
  const nextMonth=(value:string)=>{const [y,m]=value.split('-').map(Number);return new Date(Date.UTC(y,m-1+i,1,12)).toISOString().slice(0,7)};
  const statementDate=first?recurringDate(nextMonth(first.statementDate),card!.closing):undefined;
  const paymentDueDate=first?recurringDate(nextMonth(first.paymentDueDate),card!.due):undefined;
  return {name:count>1?`${input.name} · cuota ${i+1}/${count}`:input.name,amount:Math.floor(input.amount/count)+(i<input.amount%count?1:0),date:i===0?input.date:statementDate!,category:input.category,kind:'expense',recurring:input.recurring||false,paymentMethod:input.paymentMethod,purchaseDate:credit?input.date:undefined,statementDate,paymentDueDate};
 });
}
const merchant=(name:string)=>name.replace(/ · cuota \d+\/\d+$/,'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function possibleDuplicate(input:QuickExpenseInput,movements:Pick<Movement,'name'|'amount'|'date'|'purchaseDate'|'kind'>[]){
 const name=merchant(input.name),monthly=Math.floor(input.amount/(input.paymentMethod==='credit'?input.installments:1));
 return movements.some(m=>{const other=merchant(m.name);return m.kind==='expense'&&(m.purchaseDate||m.date)===input.date&&(m.amount===input.amount||Math.abs(m.amount-monthly)<=1)&&(name===other||(Math.min(name.length,other.length)>=5&&(name.includes(other)||other.includes(name))))});
}
