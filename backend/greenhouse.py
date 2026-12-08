"""Authorized employer Job Board API adapter. Never follows redirects or retries POSTs."""
import base64
import json
import re
from urllib.parse import urlsplit
import requests

HOSTS = {'boards.greenhouse.io', 'job-boards.greenhouse.io', 'boards-api.greenhouse.io'}

class Review(Exception):
    pass

def target(url):
    try:
        u = urlsplit(url)
        if u.scheme != 'https' or u.netloc not in HOSTS:
            return None
        m = re.fullmatch(r'/(?:v1/boards/)?([a-zA-Z0-9_-]+)/jobs/([0-9]+)/?', u.path)
        return m.groups() if m else None
    except ValueError:
        return None

def norm(s):
    return ' '.join(str(s).casefold().split())

def payload(job, candidate, resume_name, resume_bytes, target_id):
    if str(job.get('id')) != str(target_id) or not isinstance(job.get('questions'), list):
        raise Review('Job identity or application schema could not be verified.')
    if job.get('include_ai_disclaimer') or job.get('ai_disclaimer') or job.get('compliance') or job.get('demographic_questions') or job.get('data_compliance'):
        raise Review('Employer-specific disclosure, compliance or consent must be reviewed manually.')
    if any(q.get('required') for q in job.get('location_questions', [])):
        raise Review('Employer requires verified geographic information.')
    bank = {norm(k): str(v).strip() for k,v in candidate.get('answer_bank', {}).items()}
    # Do not guess name components from cultural naming conventions.
    first, last = bank.get('first name',''), bank.get('last name','')
    email = candidate.get('email','').strip()
    if not first or not last or not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+',email):
        raise Review('Verify email and save First Name and Last Name in the candidate answer bank.')
    if not resume_bytes or not re.fullmatch(r'.+\.(pdf|docx|txt)', resume_name, re.I):
        raise Review('A supported candidate resume is required.')
    data = {'first_name':first,'last_name':last,'email':email,'resume_content':base64.b64encode(resume_bytes).decode('ascii'),'resume_content_filename':resume_name}
    if candidate.get('phone'): data['phone'] = candidate['phone']
    for q in job['questions']:
        label = str(q.get('label',''))
        fields = q.get('fields',[])
        answered = False
        for f in fields:
            name, typ = f.get('name',''), f.get('type','')
            if name in ('first_name','last_name','email','phone') and data.get(name):
                answered = True; break
            if name == 'resume' and typ == 'input_file':
                answered = True; break
            if not re.fullmatch(r'question_\d+',name):
                continue
            # Only exact, employer/job-scoped answers are accepted for custom questions.
            ans = bank.get(norm(f'Greenhouse {job["_board"]}/{target_id}: {label}'))
            if not ans: continue
            if typ in ('input_text','textarea'):
                data[name] = ans; answered = True; break
            if typ == 'multi_value_single_select':
                options = [v['value'] for v in f.get('values',[]) if norm(v.get('label','')) == norm(ans) and 'value' in v]
                if len(options)==1:
                    data[name] = options[0]; answered = True; break
        if q.get('required') and not answered:
            raise Review('Missing or unsupported required answer: '+label[:180])
    return data

def fetch_job(board, jid):
    url = f'https://boards-api.greenhouse.io/v1/boards/{board}/jobs/{jid}'
    r = requests.get(url, params={'questions':'true'}, timeout=20, allow_redirects=False)
    if r.status_code != 200:
        raise Review(f'Job details unavailable (HTTP {r.status_code}).')
    job = r.json(); job['_board'] = board
    return job

def submit(board,jid,key,data):
    url = f'https://boards-api.greenhouse.io/v1/boards/{board}/jobs/{jid}'
    r = requests.post(url, auth=(key,''), json=data, timeout=30, allow_redirects=False)
    # No automatic retries, including rate limits and ambiguous outcomes.
    if r.status_code in (200,201):
        return 'submitted', f'Greenhouse API accepted application (HTTP {r.status_code}).'
    if 400 <= r.status_code < 500 and r.status_code not in (408,409,429):
        return 'needs_review', f'Greenhouse rejected request (HTTP {r.status_code}); review before retrying.'
    return 'submission_unknown', f'Greenhouse returned HTTP {r.status_code}; verify with employer before retrying.'
