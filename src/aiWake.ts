// Keeps the outbox independent of the inference module and its state subscriptions.
let wake:()=>void=()=>{};
export function registerAIWake(callback:()=>void){wake=callback;}
export function wakeAI(){wake();}
