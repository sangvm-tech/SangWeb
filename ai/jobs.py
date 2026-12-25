"""Prepare assignments using the same office roles as the hosted web app."""
import json
import secrets
import time
from pathlib import Path

import director

OFFICE = Path(__file__).resolve().parent.parent / "worker" / "office.json"
STAFF = json.loads(OFFICE.read_text(encoding="utf-8"))["staff"]


def text(d,key,n):
    s=d.get(key,'')
    if not isinstance(s,str) or len(s)>n:
        raise ValueError("Trường không hợp lệ hoặc quá dài.")
    return s.strip()

def create(d):
    team=STAFF.copy()
    extra=d.get("extra",[])
    if not isinstance(extra,list) or len(extra)>16:
        raise ValueError("Chỉ thêm tối đa 16 phòng.")
    for i,room in enumerate(extra):
        dept=text(room,'name',32)
        for j,role in enumerate(("Trưởng phòng","Chuyên viên","Kiểm duyệt")):
            idx=str(36+i*3+j)
            team[idx]=dict(id=idx,dept=dept,name=['Nhật','Tú','Hoa'][j],role=role,
                           skill=role+" phụ trách "+text(room,"skill",220))
    depts=d.get("departments",[])
    if not isinstance(depts,list) or not all(type(k)==int and 0<=k<len(team)//3 for k in depts):
        raise ValueError("Danh sách phòng không hợp lệ.")
    who=text(d,"person",4)
    brief=text(d,"brief",2200)
    if who not in team or not brief:
        raise ValueError("Chọn nhân viên và nhập việc cần làm.")
    return dict(id=secrets.token_hex(16), created=int(time.time()*1000),model=director.MODEL,
                project=text(d,"project",100) or "Việc chung",projectId=text(d,"projectId",70),
                notes=text(d,"notes",1600),brief=brief,person=who,departments=depts,team=team,tasks=[],report="",error="",status="queued")
