import type {CashPlan} from './cashflow';
export type CardCycle=CashPlan['cycle'];
export type CardPayment={id:string;closingDate:string;date:string;amount:number;reference:string;includedInSnapshot:boolean;includedInInvoice?:boolean;fingerprint:string};
export const cycles=(plan:CashPlan)=>[plan.cycle,...(plan.previousCycles||[])].sort((a,b)=>b.closingDate.localeCompare(a.closingDate));
export function cycleBalance(plan:CashPlan,cycle:CardCycle){const total=cycle.reportedDue??cycle.estimatedDue,paid=(plan.cardPayments||[]).filter(p=>p.closingDate===cycle.closingDate&&!p.includedInInvoice).reduce((sum,p)=>sum+p.amount,0);return {total,paid,remaining:Math.max(0,total-paid)}}
export function paymentAffectsBank(plan:CashPlan,p:CardPayment){return p.date>plan.bank.asOf||(p.date===plan.bank.asOf&&!p.includedInSnapshot&&!(plan.bank.includedPaymentIds||[]).includes(p.id))}
export function paymentOutflow(plan:CashPlan,through:string){return (plan.cardPayments||[]).filter(p=>p.date<=through&&paymentAffectsBank(plan,p)).reduce((sum,p)=>sum+p.amount,0)}
export function outstandingDue(plan:CashPlan,through:string){return cycles(plan).filter(c=>c.dueDate<=through).reduce((sum,c)=>sum+cycleBalance(plan,c).remaining,0)}
export const todayChile=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());

export function totalDebt(cards:{name:string;used:number}[],plan?:CashPlan){const ledger=plan?cycles(plan).reduce((sum,c)=>sum+cycleBalance(plan,c).remaining,0):0;const cmr=cards.filter(c=>/cmr|falabella/i.test(c.name)).reduce((sum,c)=>sum+c.used,0);return cards.filter(c=>!/cmr|falabella/i.test(c.name)).reduce((sum,c)=>sum+c.used,0)+Math.max(cmr,ledger)}
