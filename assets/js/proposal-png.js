// Reutiliza o exportador PNG da calculadora oficial (1200 × 1255).
async function renderProposalPng(d){
  const fmt=v=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:2,maximumFractionDigits:2});
  const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=1255;
  const c=canvas.getContext('2d'),B='#6B033B',G='#95A2AA',D='#303840';
  const rect=(x,y,w,h,color,r=22)=>{c.fillStyle=color;
  c.beginPath();
  c.roundRect(x,y,w,h,r);
  c.fill()};
  const txt=(t,x,y,size,color=D,bold=false,max=1100)=>{c.fillStyle=color;
  c.font=(bold?'bold ':'')+size+'px Arial';
  c.fillText(String(t),x,y,max)};
  c.fillStyle='#fff';
  c.fillRect(0,0,1200,1700);
  c.fillStyle=G;
  c.beginPath();
  c.moveTo(1200,0);
  c.lineTo(1200,340);
  c.lineTo(850,0);
  c.fill();
  const brand=new Image();brand.src='data:image/png;base64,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';
  await brand.decode();
  c.drawImage(brand,(canvas.width-250)/2,15,250,170);
  if(d.budgetReference){
    c.save();
    c.textAlign='right';
    txt('Nº DE ORÇAMENTO',1150,54,18,D,true,260);
    txt(d.budgetReference,1150,83,24,D,true,275);
    c.restore();
  }
  txt('PROPOSTA COMERCIAL',55,230,34,D,true);if(d.number)txt(d.number,55,256,22,B,true);
  txt('Data da cotação: '+d.date,55,285,32);
  txt('Indicação: '+d.client,55,340,34,B,true,1090);
  rect(40,380,1120,180,'#e9ecee');
  txt('PRODUTO',70,428,29,D,true);
  txt(d.product.replace(' — ',' - '),70,488,49,B,true,1060);
  txt('Quantidade: '+d.qty.toLocaleString('pt-BR')+' kg',70,534,32);
  rect(40,585,1120,115,B);
  c.save();
  c.textBaseline='middle';
  txt('PREÇO DE VENDA POR KG',70,642.5,34,'white',true,550);
  txt(fmt(d.p,2),650,642.5,56,'white',true,470);
  rect(40,730,1120,115,'#e9ecee');
  txt('PREÇO NET POR KG',70,787.5,34,D,true);
  txt(fmt(d.net/1000,2),650,787.5,43,D,true,470);
  c.restore();
  let y=910;for(const [k,v] of [['Pagamento',d.payment],['Retirada',d.pickup],['Condição fiscal',d.tax]]){txt(k,55,y,32,D,true,390);
  txt(v,460,y,34,B,true,680);
  c.strokeStyle=G;
  c.beginPath();
  c.moveTo(55,y+22);
  c.lineTo(1145,y+22);
  c.stroke();y+=80}txt('Validade',55,1150,32,D,true,390);
  txt('Cotação válida até as 16 horas',460,1150,34,B,true,680);if(d.demo)txt('DEMONSTRAÇÃO · DADOS FICTÍCIOS',55,1200,20,D);
  c.fillStyle=B;
  c.beginPath();
  c.moveTo(0,1255);
  c.lineTo(1200,1195);
  c.lineTo(1200,1255);
  c.fill();
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('Não foi possível gerar o PNG.');
  return blob;
}

function downloadProposalPng(blob,d){
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;
  a.download=(d.demo?'DEMONSTRACAO_':'')+'MundoNovo_Cotacao_'+(d.number||d.date).replaceAll('/','-')+'.png';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
