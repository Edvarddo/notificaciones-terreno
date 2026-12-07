# Independent OOXML validation; requires openpyxl in a QA environment only.
import sys, pathlib, zipfile
from openpyxl import load_workbook
root=pathlib.Path(sys.argv[1])
for filename in ['mensual.xlsx','cierre.xlsx']:
 with zipfile.ZipFile(root/filename) as z:
  assert z.testzip() is None
  assert all(not p.endswith('vbaProject.bin') and 'externalLink' not in p for p in z.namelist())
 w=load_workbook(root/filename)
 for s in w:
  assert all(c.data_type!='f' for row in s for c in row)
 if filename=='mensual.xlsx':
  assert w.sheetnames==['Resumen','Detalle diario','Detalle completo']
  s=w['Resumen'];d=w['Detalle diario'];c=w['Detalle completo']
  assert s['A7'].value==2 and s['E7'].value==1 and s['G7'].value==1
  assert s['C11'].value==.5 and s['C11'].number_format=='0.0%'
  assert 'A1:I1' in s.merged_cells and s['A1'].font.bold
  assert c['B6'].value=='00012345' and c['B6'].number_format=='@'
  assert c['H6'].value=='=1+1' and c['H6'].data_type=='s'
  assert c['H7'].value=='Texto < & > ñ'
  assert c.freeze_panes=='A6' and d.freeze_panes=='A6'
  assert c.auto_filter.ref=='A5:H7' and c.page_setup.orientation=='landscape'
  assert c.print_title_rows=='$1:$5' and c.print_area.endswith('$A$1:$H$7')
 else:
  s=w['Registros']
  assert s.max_column==11 and s.max_row==3
  assert s['C2'].value=='00012345' and s['F2'].value=='=1+1'
  assert s['F2'].data_type=='s' and s['I2'].value==-22.46
  assert s['K2'].value.startswith('https://www.google.com/maps/')
 print('PASS independent XLSX validation:',filename)
