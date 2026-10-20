'use client';
import {useRef,useState} from 'react';
import {Check,Plus} from 'lucide-react';
import {categories,classify,money,Movement,State} from '../lib/finance';
import {todayChile} from '../lib/card-ledger';
import {expenseSchedule,possibleDuplicate,QuickExpenseInput,quickCardOptions,recurringStart} from '../lib/quick-expense';
export default function QuickExpense({data,api,onSaved,fixed=false}:{data:State;api:string;fixed?:boolean;onSaved:(rows:Movement[])=>void}){
 const cards=quickCardOptions(data),[name,setName]=useState(''),[amount,setAmount]=useState(''),[date,setDate]=useState(todayChile()),[category,setCategory]=useState('Otros'),[customCategory,setCustomCategory]=useState(false),[method,setMethod]=useState<'cash'|'credit'>('cash'),[cardId,setCardId]=useState(cards[0]?.id||''),[installments,setInstallments]=useState(1),[busy,setBusy]=useState(false),[error,setError]=useState(''),[duplicate,setDuplicate]=useState(false),[confirmed,setConfirmed]=useState(false),lock=useRef(false);
 const rawInput:QuickExpenseInput={name:name.trim(),amount:Number(amount),date,category,paymentMethod:method,cardId,installments:method==='credit'?installments:1,recurring:fixed};
 let start=date;try{start=recurringStart(rawInput,data.cashPlan,todayChile(),cards.find(c=>c.id===cardId))}catch{}
 const input={...rawInput,date:start};
 let preview:Omit<Movement,'id'>[]=[];try{preview=expenseSchedule(input,cards.find(c=>c.id===cardId))}catch{}
 const changed=()=>{setDuplicate(false);setConfirmed(false);setError('')};
 async function save(e:React.FormEvent){e.preventDefault();if(lock.current)return;setError('');
  if(!confirmed&&possibleDuplicate(input,data.movements)){setDuplicate(true);return}
  lock.current=true;setBusy(true);try{
   let rows:Movement[];
   if(api){const response=await fetch(api+'/api/quick-expenses',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({...rawInput,scheduledDate:start,confirmDuplicate:confirmed})});const result=await response.json();if(!response.ok){if(result.possibleDuplicate)setDuplicate(true);throw Error(result.error||'No se pudo guardar el gasto')}rows=result.movements}
   else {const purchaseGroupId=crypto.randomUUID();rows=expenseSchedule(input,cards.find(c=>c.id===cardId)).map((r,i)=>({...r,id:crypto.randomUUID(),recurrenceDay:fixed?Number(date.slice(8)):null,origin:'quick',reconciliationStatus:'pending',purchaseGroupId,installmentNumber:i+1,installmentCount:input.installments,cardRef:method==='credit'?cardId:undefined}));}
   onSaved(rows);
  }catch(err){setError(err instanceof Error?err.message:'No se pudo guardar. Intenta nuevamente.')}finally{lock.current=false;setBusy(false)}
 }
 const displayDate=(value:string)=>new Date(value+'T12:00:00Z').toLocaleDateString('es-CL',{timeZone:'UTC'});
 return <form onSubmit={save} className="quick-expense"><span className="modal-symbol"><Plus/></span><h2>{fixed?'Agregar gasto fijo':'Gasto rápido'}</h2><p>{fixed?'Se repetirá cada mes desde la primera fecha que elijas.':'Regístralo ahora. Quedará pendiente de confirmar con tu cartola.'}</p><fieldset disabled={busy}>
 <label>{fixed?'Monto mensual (CLP)':'Monto total de la compra (CLP)'}<input autoFocus inputMode="numeric" name="amount" type="number" min="1" max="2000000000" step="1" required value={amount} onChange={e=>{setAmount(e.target.value);changed()}} placeholder="Ej. 15000"/></label>
 <label>Comercio o descripción<input name="name" maxLength={80} required value={name} onChange={e=>{setName(e.target.value);if(!customCategory)setCategory(classify(e.target.value));changed()}} placeholder="Ej. Supermercado" autoComplete="off"/></label>
 <div className="form-grid"><label>{fixed?'Fecha de referencia del cobro':'Fecha de compra'}<input type="date" required max={fixed?undefined:todayChile()} value={date} onInput={e=>{setDate(e.currentTarget.value);changed()}} onChange={e=>{setDate(e.target.value);changed()}}/></label><label>Categoría<select value={category} onChange={e=>{setCategory(e.target.value);setCustomCategory(true);changed()}}>{categories.map(c=><option key={c}>{c}</option>)}</select></label></div><p className="quick-hint">La categoría se sugiere según el comercio. Puedes cambiarla.</p>
 <label>{fixed?'Medio de pago':'¿Cómo pagaste?'}<select value={method} onChange={e=>{setMethod(e.target.value as 'cash'|'credit');changed()}}><option value="cash">Cuenta bancaria / débito / efectivo</option><option value="credit">Tarjeta de crédito</option></select></label>
 {method==='cash'&&<p className="quick-hint">Se descuenta de tu disponible. El saldo del plan debe incluir el dinero de esa cuenta o efectivo.</p>}
 {method==='credit'&&<><div className="form-grid"><label>Tarjeta<select required value={cardId} onChange={e=>{setCardId(e.target.value);changed()}}><option value="" disabled>Selecciona una tarjeta</option>{cards.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>{fixed?'Pagos por cobro mensual':'Número de cuotas'}<input type="number" min="1" max={fixed?1:60} readOnly={fixed} required value={installments} onChange={e=>{setInstallments(Number(e.target.value));changed()}}/></label></div>{!cards.length&&<p role="alert">Agrega tu tarjeta en Mis tarjetas para calcular el cierre.</p>}{preview.length>0&&<div className="soft-note quick-preview"><b>{preview.length===1?'Un pago':`${preview.length} cuotas`} · primera cuota {money(preview[0].amount)}</b><span>Cierre estimado: {displayDate(preview[0].statementDate!)} · pago: {displayDate(preview[0].paymentDueDate!)}</span>{preview.length>1&&<span>Último pago: {displayDate(preview[preview.length-1].paymentDueDate!)}. El total se distribuye entre los meses, sin descontarlo hoy.</span>}<span>Proyección sin intereses ni comisiones. El banco confirma las fechas y el valor final de las cuotas. No actualiza el cupo bancario.</span></div>}</>}
 {fixed&&<div className="soft-note" role="status"><b>Primer cobro a registrar: {displayDate(start)}</b><br/>{start!==date&&<>La fecha anterior ya pasó o puede estar incluida en tu saldo. Se programa el próximo cobro mensual, sin volver a registrar el anterior.<br/></>}Se registrará un gasto mensual, no una compra en cuotas. Las fechas 29–31 se ajustan al último día de los meses cortos. Puedes pausar la programación después. No se realizan cargos ni transferencias.</div>}
 {duplicate&&<div className="quick-duplicate" role="alert"><b>Hay un gasto parecido en esa fecha.</b><p>Revisa si ya lo registraste o importaste.</p><label className="checkbox"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Confirmo que es otra compra</label></div>}
 {error&&<p className="quick-error" role="alert">{error}</p>}
 <button className="primary-button full" type="submit" disabled={busy||(duplicate&&!confirmed)||(method==='credit'&&!cards.length)}><Check size={17}/>{busy?'Guardando…':fixed?'Guardar gasto fijo':'Guardar gasto'}</button>
 </fieldset></form>;
}

