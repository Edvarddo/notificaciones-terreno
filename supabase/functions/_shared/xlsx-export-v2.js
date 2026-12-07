// Write-only OOXML subset for the two existing report layouts. No formulas or external relationships.
const NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main',REL='http://schemas.openxmlformats.org/officeDocument/2006/relationships',PKG='http://schemas.openxmlformats.org/package/2006/relationships'
const xml=s=>'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+s
const esc=v=>String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;')
const str=v=>esc(String(v).replace(/_x[0-9a-f]{4}_/gi,m=>'_x005F_'+m.slice(1)))
const col=n=>{let s='';while(n>0){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26)}return s}
const coords=ref=>{const m=/^([A-Z]+)([1-9][0-9]*)$/.exec(ref);if(!m)throw Error('Referencia inválida');return [Number(m[2]),[...m[1]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)]}
function catalog(){
 const fonts=[{}],fills=[{}, {pattern:'gray125'}],borders=[{}],formats=[],styles=[{}]
 function add(list,v){const k=JSON.stringify(v);let i=list.findIndex(x=>JSON.stringify(x)===k);if(i<0){i=list.length;list.push(v)}return i}
 function style(c){const fontId=c.font?add(fonts,c.font):0,fillId=c.fill?add(fills,c.fill):0,borderId=c.border?add(borders,c.border):0,numFmtId=c.numFmt==='@'?49:c.numFmt?164+add(formats,c.numFmt):0,alignment=c.alignment;return fontId||fillId||borderId||numFmtId||alignment?add(styles,{fontId,fillId,borderId,numFmtId,alignment}):0}
 const color=c=>c?.argb?'<color rgb="'+esc(c.argb)+'"/>':''
 function render(){
  const f=fonts.map(x=>'<font>'+(x.bold?'<b/>':'')+'<sz val="'+(x.size||11)+'"/>'+color(x.color)+'<name val="'+esc(x.name||'Calibri')+'"/><family val="2"/></font>').join('')
  const fi=fills.map(x=>'<fill><patternFill patternType="'+esc(x.pattern||'none')+'">'+(x.fgColor?'<fgColor rgb="'+esc(x.fgColor.argb)+'"/><bgColor indexed="64"/>':'')+'</patternFill></fill>').join('')
  const b=borders.map(x=>'<border>'+['left','right','top','bottom','diagonal'].map(k=>x[k]?'<'+k+' style="'+esc(x[k].style||'thin')+'">'+color(x[k].color)+'</'+k+'>':'<'+k+'/>').join('')+'</border>').join('')
  const xf=styles.map(x=>{const a=x.alignment;return '<xf numFmtId="'+(x.numFmtId||0)+'" fontId="'+(x.fontId||0)+'" fillId="'+(x.fillId||0)+'" borderId="'+(x.borderId||0)+'" xfId="0"'+(x.numFmtId?' applyNumberFormat="1"':'')+(x.fontId?' applyFont="1"':'')+(x.fillId?' applyFill="1"':'')+(x.borderId?' applyBorder="1"':'')+(a?' applyAlignment="1"><alignment'+(a.horizontal?' horizontal="'+esc(a.horizontal)+'"':'')+(a.vertical?' vertical="'+esc(a.vertical==='middle'?'center':a.vertical)+'"':'')+(a.wrapText?' wrapText="1"':'')+'/></xf>':'/>')}).join('')
  return xml('<styleSheet xmlns="'+NS+'">'+(formats.length?'<numFmts count="'+formats.length+'">'+formats.map((v,i)=>'<numFmt numFmtId="'+(164+i)+'" formatCode="'+esc(v)+'"/>').join('')+'</numFmts>':'')+'<fonts count="'+fonts.length+'">'+f+'</fonts><fills count="'+fills.length+'">'+fi+'</fills><borders count="'+borders.length+'">'+b+'</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="'+styles.length+'">'+xf+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')
 }
 return {style,render}
}
class Sheet{
 constructor(name){this.name=name;this.cells=new Map();this.rows=new Map();this.merges=[];this.properties={};this.pageSetup={};this.headerFooter={};this.views=[];this._cols=[];this.next=1}
 set columns(values){this._cols=values;if(values.some(v=>v.header!=null)){values.forEach((v,i)=>{this.getCell(1,i+1).value=v.header??''});this.next=2}}
 get columns(){return this._cols}
 getCell(r,c){if(typeof r==='string')[r,c]=coords(r);if(!Number.isInteger(r)||!Number.isInteger(c)||r<1||r>1048576||c<1||c>16384)throw Error('Celda fuera de rango');const k=r+':'+c;if(!this.cells.has(k))this.cells.set(k,{r,c});return this.cells.get(k)}
 getRow(r){if(!this.rows.has(r))this.rows.set(r,{});return this.rows.get(r)}
 mergeCells(...a){this.merges.push(a.length===1?a[0]:col(a[1])+a[0]+':'+col(a[3])+a[2])}
 addRow(value){const r=this.next++;this._cols.forEach((c,i)=>{this.getCell(r,i+1).value=Array.isArray(value)?value[i]:value[c.key]})}
 render(cat){
  const byRow=new Map();let lastR=1,lastC=Math.max(1,this.columns.length)
  for(const c of this.cells.values()){if(!byRow.has(c.r))byRow.set(c.r,[]);byRow.get(c.r).push(c);lastR=Math.max(lastR,c.r);lastC=Math.max(lastC,c.c)}
  for(const r of this.rows.keys())if(!byRow.has(r))byRow.set(r,[])
  const rows=[...byRow].sort((a,b)=>a[0]-b[0]).map(([r,cells])=>'<row r="'+r+'"'+(this.rows.get(r)?.height?' ht="'+this.rows.get(r).height+'" customHeight="1"':'')+'>'+cells.sort((a,b)=>a.c-b.c).map(c=>{
   const ref=col(c.c)+c.r,style=cat.style(c),attrs=' r="'+ref+'"'+(style?' s="'+style+'"':'')
   if(c.value==null)return '<c'+attrs+'/>'
   if(typeof c.value==='number')return Number.isFinite(c.value)?'<c'+attrs+'><v>'+c.value+'</v></c>':'<c'+attrs+'/>'
   if(typeof c.value==='boolean')return '<c'+attrs+' t="b"><v>'+(c.value?1:0)+'</v></c>'
   if(typeof c.value!=='string')throw Error('Solo se admiten valores escalares')
   return '<c'+attrs+' t="inlineStr"><is><t xml:space="preserve">'+str(c.value.slice(0,32767))+'</t></is></c>'
  }).join('')+'</row>').join('')
  const view=this.views[0]||{},pane=view.state==='frozen'&&view.ySplit?'<pane ySplit="'+view.ySplit+'" topLeftCell="A'+(view.ySplit+1)+'" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A'+(view.ySplit+1)+'" sqref="A'+(view.ySplit+1)+'"/>':''
  const p=this.pageSetup,m=p.margins||{},margin=(k,def)=>Number.isFinite(m[k])?m[k]:def
  return xml('<worksheet xmlns="'+NS+'"><sheetPr>'+(p.fitToPage?'<pageSetUpPr fitToPage="1"/>':'')+'</sheetPr><dimension ref="A1:'+col(lastC)+lastR+'"/><sheetViews><sheetView workbookViewId="0"'+(view.showGridLines===false?' showGridLines="0"':'')+'>'+pane+'</sheetView></sheetViews><sheetFormatPr defaultRowHeight="'+(this.properties.defaultRowHeight||15)+'"/>'+(this.columns.length?'<cols>'+this.columns.map((c,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+(c.width||12)+'" customWidth="1"/>').join('')+'</cols>':'')+'<sheetData>'+rows+'</sheetData>'+(this.autoFilter?'<autoFilter ref="'+esc(this.autoFilter.from+':'+this.autoFilter.to)+'"/>':'')+(this.merges.length?'<mergeCells count="'+this.merges.length+'">'+this.merges.map(r=>'<mergeCell ref="'+esc(r)+'"/>').join('')+'</mergeCells>':'')+'<printOptions horizontalCentered="'+(p.horizontalCentered?1:0)+'" verticalCentered="'+(p.verticalCentered?1:0)+'"/><pageMargins left="'+margin('left',.7)+'" right="'+margin('right',.7)+'" top="'+margin('top',.75)+'" bottom="'+margin('bottom',.75)+'" header="'+margin('header',.3)+'" footer="'+margin('footer',.3)+'"/>'+(p.paperSize?'<pageSetup paperSize="'+p.paperSize+'" orientation="'+esc(p.orientation||'portrait')+'" fitToWidth="'+(p.fitToWidth??1)+'" fitToHeight="'+(p.fitToHeight??0)+'"/>':'')+(this.headerFooter.oddFooter?'<headerFooter><oddFooter>'+esc('&C'+this.headerFooter.oddFooter)+'</oddFooter></headerFooter>':'')+'</worksheet>')
 }
}
export function crearClaseWorkbook(zipSync,strToU8){
 return class Workbook{
  constructor(){this.sheets=[];this.xlsx={writeBuffer:async()=>this.write()}}
  addWorksheet(name){if(typeof name!=='string'||name.length>31||/[\\/?*\[\]:]/.test(name)||this.sheets.some(s=>s.name===name))throw Error('Nombre de hoja inválido');const s=new Sheet(name);this.sheets.push(s);return s}
  write(){
   if(!this.sheets.length)throw Error('Libro sin hojas')
   const cat=catalog(),files={},add=(name,body)=>{files[name]=strToU8(body)},names=[]
   this.sheets.forEach((s,i)=>{
    add('xl/worksheets/sheet'+(i+1)+'.xml',s.render(cat))
    const name="'"+s.name.replace(/'/g,"''")+"'!"
    if(s.pageSetup.printArea)names.push('<definedName name="_xlnm.Print_Area" localSheetId="'+i+'">'+esc(name+s.pageSetup.printArea.replace(/([A-Z]+)([0-9]+)/g,(_,c,r)=>'$'+c+'$'+r))+'</definedName>')
    if(s.pageSetup.printTitlesRow)names.push('<definedName name="_xlnm.Print_Titles" localSheetId="'+i+'">'+esc(name+s.pageSetup.printTitlesRow.split(':').map(v=>'$'+v).join(':'))+'</definedName>')
   })
   add('xl/styles.xml',cat.render())
   add('xl/workbook.xml',xml('<workbook xmlns="'+NS+'" xmlns:r="'+REL+'"><bookViews><workbookView/></bookViews><sheets>'+this.sheets.map((s,i)=>'<sheet name="'+esc(s.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets>'+(names.length?'<definedNames>'+names.join('')+'</definedNames>':'')+'</workbook>'))
   add('xl/_rels/workbook.xml.rels',xml('<Relationships xmlns="'+PKG+'">'+this.sheets.map((s,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+REL+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="rId'+(this.sheets.length+1)+'" Type="'+REL+'/styles" Target="styles.xml"/></Relationships>'))
   add('_rels/.rels',xml('<Relationships xmlns="'+PKG+'"><Relationship Id="rId1" Type="'+REL+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'))
   add('[Content_Types].xml',xml('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+this.sheets.map((s,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>'))
   return zipSync(files,{level:6})
  }
 }
}
