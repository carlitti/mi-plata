import {allocation,State} from './finance';
import {lastBusinessDay} from './cashflow';
import {cycles,cycleBalance,paymentOutflow,todayChile} from './card-ledger';
import {creditBillingDates,recurringDate} from './billing';
export type Commitment={key:string;name:string;amount:number;date:string;estimated:boolean;paydayFunded?:boolean};
const nextMonth=(month:string)=>{const [y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m,1,12)).toISOString().slice(0,7)};
const difference=(a:string,b:string)=>Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/86400000);
export function spendingPlan(data:State,today=todayChile(),simulation?:{nextSavingPercent:number;expectedSalary?:number;currentBalance?:number}){
 if(simulation&&(!Number.isInteger(simulation.nextSavingPercent)||simulation.nextSavingPercent<0||simulation.nextSavingPercent>100))throw Error('El porcentaje simulado debe estar entre 0 y 100');
 if(simulation?.expectedSalary!==undefined&&(!Number.isSafeInteger(simulation.expectedSalary)||simulation.expectedSalary<0||simulation.expectedSalary>2000000000))throw Error('Sueldo simulado inválido');
 if(simulation?.currentBalance!==undefined&&(!Number.isSafeInteger(simulation.currentBalance)||Math.abs(simulation.currentBalance)>2000000000))throw Error('Saldo simulado inválido');
 const plan=data.cashPlan;if(!plan)return null;
 const currentMonth=today.slice(0,7),incomeReceived=data.movements.filter(m=>m.kind==='income'&&m.category==='Sueldo'&&m.date<=today&&m.date.slice(0,7)===currentMonth);
 let payday=lastBusinessDay(currentMonth,plan.holidays);
 if(payday<today||incomeReceived.length)payday=lastBusinessDay(nextMonth(currentMonth),plan.holidays);
 const scheduledSalary=data.movements.filter(m=>m.kind==='income'&&m.category==='Sueldo'&&m.date>today).sort((a,b)=>a.date.localeCompare(b.date))[0];
 if(scheduledSalary&&scheduledSalary.date<=payday)payday=scheduledSalary.date;
 const followingPayday=lastBusinessDay(nextMonth(payday.slice(0,7)),plan.holidays),days=Math.max(1,difference(today,payday));
 const expectedSalary=simulation?.expectedSalary??(scheduledSalary?.date===payday?data.movements.filter(m=>m.kind==='income'&&m.category==='Sueldo'&&m.date===payday).reduce((sum,m)=>sum+m.amount,0):data.salary);
 const currentCash=data.movements.filter(m=>m.date>plan.bank.asOf&&m.date<=today&&m.paymentMethod!=='credit').reduce((sum,m)=>sum+(m.kind==='income'?m.amount:-m.amount),0);
 const balance=simulation?.currentBalance??(plan.bank.available+currentCash-paymentOutflow(plan,today));
 const commitments:Commitment[]=[],keys=new Set<string>(),invoiceDates=new Set(cycles(plan).map(c=>c.closingDate));
 const append=(entry:Commitment)=>{if(entry.amount>0&&!keys.has(entry.key)){keys.add(entry.key);commitments.push(entry)}};
 for(const c of cycles(plan))append({key:'invoice:'+c.closingDate,name:c.name+' · '+c.closingDate,amount:cycleBalance(plan,c).remaining,date:c.dueDate,estimated:c.reportedDue===null});
 const addExpense=(m:State['movements'][number],date:string,projected:boolean)=>{
  const credit=m.paymentMethod==='credit';let due=date;
  if(credit){
   const billing=m.statementDate&&m.paymentDueDate?creditBillingDates(date,Number(m.statementDate.slice(8)),Number(m.paymentDueDate.slice(8))):null;
   const statement=projected?billing?.statementDate:m.statementDate;
   if(statement&&invoiceDates.has(statement))return;
   due=projected?billing?.paymentDueDate||'':m.paymentDueDate||'';
   if(!due)return;
  }else if(date<=today)return; // Already counted in the balance, not another reservation.
  append({key:[m.name.trim().toLowerCase(),m.amount,date,credit?'credit':'cash'].join('|'),name:m.name,amount:m.amount,date:due,estimated:projected||credit,paydayFunded:!credit&&m.schedule==='payday'});
 };
 for(const m of data.movements.filter(m=>m.kind==='expense'))addExpense(m,m.date,false);
 for(const template of data.movements.filter(m=>m.kind==='expense'&&m.recurring&&!m.recurrencePaused)){
  for(let month=currentMonth;month<=followingPayday.slice(0,7);month=nextMonth(month)){
   const date=template.schedule==='payday'?lastBusinessDay(month,plan.holidays):recurringDate(month,template.recurrenceDay||Number(template.date.slice(8)));
   if(date<=today||date<template.date||(template.recurrenceResumeDate&&date<template.recurrenceResumeDate))continue;
   addExpense(template,date,true);
  }
 }
 const before=commitments.filter(c=>c.date<payday||(c.date===payday&&!c.paydayFunded)),after=commitments.filter(c=>(c.date>payday||(c.date===payday&&c.paydayFunded))&&c.date<=followingPayday&&!(c.date===followingPayday&&c.paydayFunded));
 const beforeTotal=before.reduce((s,c)=>s+c.amount,0),afterTotal=after.reduce((s,c)=>s+c.amount,0);
 const receivedSalary=incomeReceived.reduce((sum,m)=>sum+m.amount,0),monthlySaving=allocation(receivedSalary,data.rule,data.auto),nextSaving=simulation?allocation(expectedSalary,[100-simulation.nextSavingPercent,0,simulation.nextSavingPercent],Math.min(data.auto,simulation.nextSavingPercent)):allocation(expectedSalary,data.rule,data.auto);
 const contributions=(data.savingsEvents||[]).filter(e=>e.date.slice(0,7)===currentMonth&&e.date<=today),bike=data.goals.find(g=>g.main);
 const contributed=contributions.reduce((s,e)=>s+e.amount,0),bikeContributed=contributions.filter(e=>e.goalId===bike?.id).reduce((s,e)=>s+e.amount,0);
 const savedInGoals=data.goals.reduce((s,g)=>s+g.saved,0);
 const savingsReserve=Math.max(savedInGoals,contributed)+Math.max(0,monthlySaving.saving-contributed);
 const bikeReserved=Math.max(bike?.saved||0,bikeContributed)+Math.max(0,monthlySaving.bike-bikeContributed);
 // Future salary never increases today's cash. Only a funding gap for later bills is reserved now.
 const laterGap=Math.max(0,afterTotal+nextSaving.saving-expectedSalary);
 const raw=balance-beforeTotal-savingsReserve-laterGap,available=Math.max(0,raw),daily=Math.floor(available/days),weekly=Math.floor(available*Math.min(7,days)/days);
 const unknownCredit=data.movements.filter(m=>m.kind==='expense'&&m.paymentMethod==='credit'&&!m.paymentDueDate&&!(m.statementDate&&invoiceDates.has(m.statementDate))).length;
 return {futureSnapshot:plan.bank.asOf>today,today,payday,followingPayday,days,balance,available,shortfall:Math.max(0,-raw),daily,weekly,before,beforeTotal,after,afterTotal,laterGap,savingsReserve,bikeReserved,expectedSalary,nextSaving:nextSaving.saving,nextBike:nextSaving.bike,staleDays:Math.max(0,difference(plan.bank.asOf,today)),unknownCredit,untrackedCards:data.cards.filter(c=>!/cmr|falabella/i.test(c.name)&&c.used>0).length,unverifiedCalendar:Number(payday.slice(0,4))!==plan.calendarYear||Number(followingPayday.slice(0,4))!==plan.calendarYear,estimated:commitments.some(c=>c.date<=followingPayday&&c.estimated)};
}

