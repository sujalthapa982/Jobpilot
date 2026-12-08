import tempfile, unittest, uuid
from pathlib import Path
from unittest.mock import patch
from backend import main as m
from fastapi.testclient import TestClient

class BatchTests(unittest.TestCase):
    def test_batch(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(m,'DB',Path(temp)/'db.sqlite'), patch.object(m,'RESUMES',Path(temp)), patch.dict(m.os.environ,{'JOBPILOT_GREENHOUSE_SUBMISSION_KEYS':'{"demo":"test-only"}'}):
            m.init_db(); cid=str(uuid.uuid4()); p=Path(temp)/(cid+'_resume.pdf');p.write_bytes(b'%PDF-test'); t=m.now()
            with m.conn() as c:
                c.execute('insert into candidates(id,name,email,resume_path,resume_name,answer_bank,created_at,updated_at) values(?,?,?,?,?,?,?,?)',(cid,'Demo Applicant','demo@example.com',str(p),'resume.pdf','{"First Name":"Demo","Last Name":"Applicant"}',t,t))
                for i,url in enumerate(['https://job-boards.greenhouse.io/demo/jobs/42','https://job-boards.greenhouse.io/demo/jobs/43','https://boards.greenhouse.io/demo/jobs/42','https://www.indeed.com/job/example','https://job-boards.greenhouse.io/demo/jobs/44']):
                    c.execute('insert into jobs(id,job_title,job_url,created_at) values(?,?,?,?)',(str(i),'Engineer',url,t))
                    c.execute('insert into applications(id,candidate_id,job_id,status,created_at,updated_at) values(?,?,?,?,?,?)',(str(i),cid,str(i),'prepared',t,t))
            def fetch(board,jid):
                questions=[] if jid!='43' else [{'label':'Unanswered question','required':True,'fields':[{'name':'question_999','type':'input_text'}]}]
                return {'_board':board,'id':int(jid),'title':'Engineer','questions':questions}
            client=TestClient(m.app)
            self.assertEqual(client.get('/api/authorized/preview',params={'candidate_id':cid}).status_code,401)
            self.assertEqual(client.post('/api/authorized/run',json={'candidate_id':cid,'application_ids':['0'],'confirmed':True}).status_code,401)
            with patch.object(m,'session_user',return_value={'id':'owner'}), patch.object(m.gh,'fetch_job',side_effect=fetch), patch.object(m.gh,'submit',return_value=('submitted','Mock API accepted')) as send, patch.object(m.time,'sleep'):
                preview=client.get('/api/authorized/preview',params={'candidate_id':cid}).json();self.assertEqual(len(preview['eligible']),4)
                res=client.post('/api/authorized/run',json={'candidate_id':cid,'application_ids':['0','1','2','3','4'],'confirmed':True});self.assertEqual(res.status_code,200,res.text)
                self.assertEqual(res.json()['counts'],{'submitted':2,'needs_review':3,'submission_unknown':0,'skipped':0});self.assertEqual(send.call_count,2)
                self.assertEqual(send.call_args.args[3]['resume_content_filename'],'resume.pdf')
                replay=client.post('/api/authorized/run',json={'candidate_id':cid,'application_ids':['0'],'confirmed':True}).json();self.assertEqual(replay['counts']['skipped'],1);self.assertEqual(send.call_count,2)
if __name__=='__main__': unittest.main()
