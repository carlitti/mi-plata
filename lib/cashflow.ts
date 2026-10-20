import type {CardCycle,CardPayment} from './card-ledger';
import {cycleBalance,outstandingDue,paymentOutflow,todayChile} from './card-ledger';
export type CashPlan={
  bank:{name:string;asOf:string;available:number;ledger:number|null;retentions:number|null;includedPaymentIds?:string[]};
  cycle:{name:string;closingDate:string;dueDate:string;previousBalance:number;charges:number;payments:number;estimatedDue:number;reportedDue:number|null;pendingReview:number;baseUnbilledCharges?:number;installmentProjection?:{name:string;amount:number;installment:number;installments:number;sourceClosing:string;originalDate:string}[]};
  paydayExpenseIds?:string[];previousCycles?:CardCycle[];cardPayments?:CardPayment[];
  paydayRule:'last-business-day';holidays:string[];calendarYear:number;
};
export function lastBusinessDay(month:string,holidays:string[]=[]){
  const [year,m]=month.split('-').map(Number),day=new Date(Date.UTC(year,m,0,12));
  while([0,6].includes(day.getUTCDay())||holidays.includes(day.toISOString().slice(0,10)))day.setUTCDate(day.getUTCDate()-1);
  return day.toISOString().slice(0,10);
}
export function cashForecast(plan:CashPlan,salary:number,saving:number,movements:{date:string;amount:number;kind:string;category:string;paymentMethod?:string}[]=[]){
  const month=plan.bank.asOf.slice(0,7),payday=lastBusinessDay(month,plan.holidays),now=todayChile(),horizon=plan.cycle.dueDate>now?plan.cycle.dueDate:now;
  const alreadyPaid=movements.some(m=>m.kind==='income'&&m.category==='Sueldo'&&m.date.slice(0,7)===month&&m.date<=plan.bank.asOf);
  // The bank snapshot already includes every prior deposit and withdrawal.
  const futureCash=movements.filter(m=>m.date>plan.bank.asOf&&m.date<=horizon&&m.paymentMethod!=='credit').reduce((sum,m)=>sum+(m.kind==='income'?m.amount:-m.amount),0);
  const scheduledSalary=movements.some(m=>m.kind==='income'&&m.category==='Sueldo'&&m.date>plan.bank.asOf&&m.date<=horizon);
  const expectedSalary=!alreadyPaid&&!scheduledSalary&&payday>plan.bank.asOf&&payday<=horizon?salary:0;
  const due=cycleBalance(plan,plan.cycle).remaining,reservedDue=outstandingDue(plan,horizon),outflow=paymentOutflow(plan,horizon);
  const actualCash=movements.filter(m=>m.date>plan.bank.asOf&&m.date<=now&&m.paymentMethod!=='credit').reduce((sum,m)=>sum+(m.kind==='income'?m.amount:-m.amount),0),currentBank=plan.bank.available+actualCash-paymentOutflow(plan,now);
  return {payday,expectedSalary,due,reservedDue,currentBank,afterCardNow:currentBank-reservedDue,afterCard:plan.bank.available+futureCash+expectedSalary-outflow-reservedDue,afterSaving:plan.bank.available+futureCash+expectedSalary-outflow-reservedDue-saving};
}
