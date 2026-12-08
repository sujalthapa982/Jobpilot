import unittest
from unittest.mock import patch, Mock
from backend import greenhouse as gh

class AdapterTests(unittest.TestCase):
    def setUp(self):
        self.job={'id':42,'_board':'demo','questions':[{'label':'Resume','required':True,'fields':[{'name':'resume','type':'input_file'}]},{'label':'Python years','required':True,'fields':[{'name':'question_1','type':'input_text'}]}]}
        self.c={'email':'demo@example.com','answer_bank':{'First Name':'Demo','Last Name':'Applicant','Greenhouse demo/42: Python years':'3'}}
    def test_target(self):
        self.assertEqual(gh.target('https://job-boards.greenhouse.io/demo/jobs/42'),('demo','42'))
        self.assertIsNone(gh.target('https://indeed.com/demo/jobs/42'))
        self.assertIsNone(gh.target('https://boards.greenhouse.io.evil.test/demo/jobs/42'))
    def test_resume_and_answer(self):
        d=gh.payload(self.job,self.c,'resume.pdf',b'PDF',42)
        self.assertEqual(d['resume_content'],'UERG');self.assertEqual(d['question_1'],'3')
    def test_unknown(self):
        self.c['answer_bank'].pop('Greenhouse demo/42: Python years')
        with self.assertRaises(gh.Review): gh.payload(self.job,self.c,'resume.pdf',b'PDF',42)
    def test_consent(self):
        self.job['data_compliance']=[{'requires_consent':True}]
        with self.assertRaises(gh.Review): gh.payload(self.job,self.c,'resume.pdf',b'PDF',42)
    def test_wrong_job(self):
        with self.assertRaises(gh.Review): gh.payload(self.job,self.c,'resume.pdf',b'PDF',43)
    @patch('backend.greenhouse.requests.post')
    def test_api_success(self,post):
        post.return_value=Mock(status_code=200)
        self.assertEqual(gh.submit('demo','42','test',{})[0],'submitted')
        self.assertFalse(post.call_args.kwargs['allow_redirects'])
    @patch('backend.greenhouse.requests.post')
    def test_no_retry(self,post):
        post.return_value=Mock(status_code=429)
        self.assertEqual(gh.submit('demo','42','test',{})[0],'submission_unknown');self.assertEqual(post.call_count,1)
if __name__=='__main__': unittest.main()
