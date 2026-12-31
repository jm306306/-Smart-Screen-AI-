import PDFDocument = require('pdfkit');
import { existsSync } from 'node:fs';
import { ServiceUnavailableException } from '@nestjs/common';
import type { LimsService } from './lims.service';

type Report = Awaited<ReturnType<LimsService['reportDetail']>>;

export function reportPdf(r:Report): Promise<Buffer> {
  const doc=new PDFDocument({size:'A4',margin:0,bufferPages:true,info:{Title:r.no+' 检测报告'}});
  const fonts=[
    [process.env.REPORT_PDF_FONT,process.env.REPORT_PDF_FONT_FAMILY],
    ['/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc','NotoSansCJKsc-Regular'],
    ['/System/Library/Fonts/Supplemental/Arial Unicode.ttf'],
    ['/System/Library/Fonts/Supplemental/Songti.ttc','STSongti-SC-Regular'],
  ];
  const ready=fonts.some(([path,family])=>{
    if (!path || !existsSync(path)) return false;
    try { if (family) doc.font(path,family); else doc.font(path); return true; } catch { return false; }
  });
  if (!ready) throw new ServiceUnavailableException('缺少中文字体，请配置 REPORT_PDF_FONT');
  if (!r.verify.qr) throw new ServiceUnavailableException('验真码生成失败');
  const chunks:Buffer[]=[];
  const output=new Promise<Buffer>((resolve,reject)=>{
    doc.on('data',b=>chunks.push(b)).on('end',()=>resolve(Buffer.concat(chunks))).on('error',reject);
  });
  const blue='#145885',ink='#172e42',muted='#46637a';
  let y=0;
  function header() {
    doc.fillColor(blue).fontSize(11).text('检验检测报告    /    '+r.no,42,28,{width:510});
    doc.moveTo(42,54).lineTo(553,54).strokeColor(blue).stroke();
    y=69;
  }
  function room(height:number) {
    if (y+height>782) { doc.addPage(); header(); }
  }
  function line(content:string,size=10,color=ink) {
    doc.fontSize(size);
    const h=doc.heightOfString(content,{width:510})+6;
    room(h);
    doc.fontSize(size).fillColor(color).text(content,42,y,{width:510});
    y=doc.y+6;
  }
  header();
  line(r.title,18);
  if (r.supersedesNo) line('修订版    替代 '+r.supersedesNo,10,blue);
  line('委托单位    '+r.client+'     /     委托单    '+r.snapshot.entrustNo);
  line('合同编号    '+(r.contractNo||'—')+'     /     标准    '+(r.standardCode||'—')+'     /     签发    '+r.issuedAt,9,muted);
  const widths=[116,100,96,122,77];
  const columns=['检测项目','方法','限值','结果 / 单位','判定'];
  let sampleTitle='';
  function row(values:string[],head=false) {
    doc.fontSize(9);
    const height=Math.max(...values.map((v,i)=>doc.heightOfString(v,{width:widths[i]-12})))+12;
    if(!head && y+height>782) {
      doc.addPage(); header();
      line(sampleTitle+'（续）',11,blue);
      row(columns,true);
    } else room(height);
    doc.rect(42,y,511,height).fill(head?blue:'#eef5f9');
    let x=42;
    values.forEach((v,i)=>{
      doc.fontSize(9).fillColor(head?'white':v==='超标'?'#ac2525':ink).text(v,x+6,y+5,{width:widths[i]-12});
      x+=widths[i];
    });
    y+=height+2;
  }
  for (const s of r.snapshot.samples) {
    room(95);
    sampleTitle=s.code+'   '+s.name;
    line(sampleTitle,11,blue);
    row(columns,true);
    for (const t of s.rows) {
      row([String(t.itemName),String(t.methodCode||t.methodName||'—'),t.limitValue==null?'—':(t.limitOp||'')+t.limitValue,
        t.result+' '+(t.unit||''),t.judge==='pass'?'合格':t.judge==='fail'?'超标':'未判定']);
      if(t.retest?.measurement) line('复检 '+t.retest.code+'    原值 '+t.retest.original+'    复检值 '+t.retest.measurement.result+'    采用'+(t.retest.choice==='original'?'原值':'复检值'),9,muted);
      if(t.curveSource) line('曲线 '+t.curveSource.code+'    原始响应 '+t.curveSource.response,9,muted);
    }
    y+=10;
  }
  line('检测结论',12,blue);
  line(r.conclusion||'—');
  room(192);
  for(const [i,step] of r.steps.entries()){
    const sign=r.signs.find(s=>s.step===step.step);
    const x=42+i*170;
    doc.fontSize(10).fillColor(ink).text(step.label+'    '+(sign?.signerName||'—'),x,y,{width:164});
    if(sign?.image) doc.image(sign.image,x,y+21,{fit:[110,29]});
    doc.fontSize(8).fillColor(muted).text(sign?.signedAt||'',x,y+52,{width:164});
  }
  y+=80;
  doc.image(r.verify.qr,42,y,{width:85});
  doc.fontSize(11).fillColor(blue).text('扫码核验签发状态     '+r.verify.code,143,y+3,{width:402});
  doc.fontSize(9).fillColor(ink).text(r.seal.value?'机构签章    '+r.seal.provider+'\n'+r.seal.value:'本报告未配置机构签章',143,y+30,{width:402});
  const pages=doc.bufferedPageRange().count;
  for(let i=0;i<pages;i++){
    doc.switchToPage(i);
    doc.fontSize(9).fillColor(muted).text(r.no+'    /    '+r.verify.code+'                                    第 '+(i+1)+' 页，共 '+pages+' 页',42,802,{width:510});
  }
  doc.end();
  return output;
}
