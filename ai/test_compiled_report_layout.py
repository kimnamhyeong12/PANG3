"""Validate the actual HWPX table spans, dates, list ordering and preserved photographs."""
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from PIL import Image
from compiled_report import build

def main():
    output=Path(__file__).resolve().parents[1]/'backend/target/compiled-layout-test'
    output.mkdir(parents=True,exist_ok=True)
    photos=[]
    for stage,color in [('작업 전','red'),('작업 중','green'),('작업 후','blue')]:
        file=output/(color+'.jpg');Image.new('RGB',(420,300),color).save(file)
        photos.append({'path':str(file),'slot':stage,'comment':stage+' 설명'})
    map_file=output/'map.jpg';Image.new('RGB',(800,350),'white').save(map_file)
    def item(address,completed):
        return {'address':address,'title':address,'completedAt':completed,'author':{'name':'검증자'},
                'stageDates':{'before':'2026-10-09','during':'2026-10-11','after':completed[:10]},
                'photo_files':photos,'map_file':str(map_file),'comment':'보존할 본문'}
    payload={'output_path':str(output/'compiled-layout.hwpx'),'report':{'reportId':1,'title':'통합보고서 배치 검증','status':'DRAFT','createdAt':'2026-12-09'},
             'project':{'name':'검증 프로젝트','groupName':'검증 그룹'},
             'summary':{'period':{'from':'2026-10-09','to':'2026-10-13'},'totalCount':2,'authors':['검증자']},
             'sections':[{'label':'A동','items':[item('나중 현장','2026-10-13T10:00:00')]},{'label':'B동','items':[item('먼저 현장','2026-10-09T10:00:00')]}]}
    result=build(payload)
    with ZipFile(result) as package:
        assert package.testzip() is None
        documents=[ET.fromstring(package.read(name)) for name in package.namelist() if name.startswith('Contents/') and name.endswith('.xml')]
        text=' '.join(''.join(node.itertext()) for node in documents)
        for required in ['보고 대상 기간','2026-10-09 ~ 2026-10-13','작업 전(2026-10-09)','작업 중(2026-10-11)','작업 후(2026-10-13)','보존할 본문','작업 전 설명','작업 후 설명']:
            assert required in text,required
        assert '작업처리시간' not in text
        assert text.index('먼저 현장')<text.index('나중 현장'),'Location list must be globally completion-date ascending'
        grids=[node for doc in documents for node in doc.iter() if node.tag.endswith('}tbl') and node.get('rowCnt')=='4' and node.get('colCnt')=='3']
        assert len(grids)==2,len(grids)
        for table in [node for doc in documents for node in doc.iter() if node.tag.endswith('}tbl')]:
            outer=next(node for node in table if node.tag.endswith('}sz'))
            rows=[node for node in table if node.tag.endswith('}tr')]
            heights=[max(int(size.get('height','0')) for cell in row if cell.tag.endswith('}tc')
                         for size in cell if size.tag.endswith('}cellSz')) for row in rows]
            assert all(height>0 for height in heights),'Rows must remain visible in independent readers'
            assert int(outer.get('height','0'))==sum(heights),'Outer table height must reserve all photo and text rows'
        for grid in grids:
            assert sum(node.get('colSpan')=='3' for node in grid.iter() if node.tag.endswith('cellSpan'))==2,'Map rows must span all three columns'
        dims={(node.get('dimwidth'),node.get('dimheight')) for doc in documents for node in doc.iter() if node.tag.endswith('imgDim')}
        assert ('120000','52500') in dims and ('75000','82500') in dims,dims
    print('PASS compiled HWPX: full-width location map, three stage columns, dates, chronological location list and complete photo/memo preservation')

if __name__=='__main__':main()
