// Only called after the existing server-side commercial module authorization.
export async function saveAuthorizedOffer(db: any, body: any, actor: string) {
  if (!actor || typeof body?.date !== "string" || !Array.isArray(body?.changes)) return {status:422,body:{error:"invalid_offer"}};
  const {data,error}=await db.rpc("mn_offer_save_with_graph_queue",{p_date:body.date,p_product:body.product,p_changes:body.changes,p_actor:actor});
  if(error){
    const allowed=["delivery_year_conflict","invalid_offer","invalid_changes","invalid_cell","invalid_year_or_price","duplicate_cell"];
    const message=allowed.includes(error.message)?error.message:"offer_save_unavailable";
    return {status:message==="offer_save_unavailable"?503:422,body:{error:message}};
  }
  return {status:200,body:{saved:data.saved,queued:data.queued,blocked:data.blocked,excel_status:data.queued?"pending":data.blocked?"blocked":"no_change"}};
}
