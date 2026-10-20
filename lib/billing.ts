const dayOf=(year:number,month:number,day:number)=>new Date(Date.UTC(year,month,Math.min(day,new Date(Date.UTC(year,month+1,0)).getUTCDate()),12));
export function creditBillingDates(purchase:string,closingDay:number,dueDay:number){
 const [year,month,day]=purchase.split('-').map(Number);
 const closing=dayOf(year,month-1+(day>closingDay?1:0),closingDay);
 const due=dayOf(closing.getUTCFullYear(),closing.getUTCMonth()+(dueDay<=closingDay?1:0),dueDay);
 return {statementDate:closing.toISOString().slice(0,10),paymentDueDate:due.toISOString().slice(0,10)};
}
export function recurringDate(month:string,day:number){const [year,m]=month.split('-').map(Number);return dayOf(year,m-1,day).toISOString().slice(0,10)}
