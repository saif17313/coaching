/**
 * A10 allocation preview: spreads an amount received (integer paisa) over open dues in the given order
 * (the caller passes them oldest first). Never allocates more than a due's outstanding amount; whatever is
 * left over is returned as `unallocated` so the screen can say so instead of recording an advance.
 */
export function allocateOldestFirst(dues,amount){
 if(!Number.isSafeInteger(amount)||amount<0)throw new RangeError('amount must be a non-negative integer (paisa)');
 let left=amount;const allocations=[];
 for(const due of dues){
  if(left<=0)break;
  const open=Number.isSafeInteger(due.outstanding)?Math.max(0,due.outstanding):0;
  if(open===0)continue;
  const take=Math.min(open,left);allocations.push({id:due.id,amount:take});left-=take;
 }
 return {allocations,unallocated:left};
}
