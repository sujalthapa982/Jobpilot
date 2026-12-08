import tempfile, unittest
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend import main as m

class ResumeTransferTests(unittest.TestCase):
    def test_pdf_response_and_missing_file(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(m,'DB',Path(temp)/'db.sqlite'):
            m.init_db(); p=Path(temp)/'sample.pdf'; data=b'%PDF-1.4\nfixture bytes'; p.write_bytes(data); t=m.now()
            with m.conn() as c:
                c.execute('insert into candidates(id,name,email,resume_path,resume_name,created_at,updated_at) values(?,?,?,?,?,?,?)',('fixture','Fixture','fixture@example.test',str(p),'My Resume.pdf',t,t))
            client=TestClient(m.app)
            response=client.get('/api/extension/resume/fixture')
            self.assertEqual(response.status_code,200)
            self.assertEqual(response.content,data)
            self.assertEqual(response.headers['content-type'],'application/pdf')
            self.assertIn('My%20Resume.pdf',response.headers['content-disposition'])
            p.unlink(); self.assertEqual(client.get('/api/extension/resume/fixture').status_code,404)
