import json,re
p='docs/openapi.json'
d=json.load(open(p)); paths=d['paths']; d['info']['description']='API reference for the implemented CareSync endpoints. External integrations and privacy/security controls require independent verification.'
string={'type':'string'}
objid={'type':'string','pattern':'^[a-fA-F0-9]{24}$','example':'507f1f77bcf86cd799439011'}
def obj(properties,required=()): return {'type':'object','properties':properties,'additionalProperties':False, **({'required':list(required)} if required else {})}
def simple(path,method,summary,security=True):
  x={'summary':summary,'responses':{'200':{'description':'Successful response'},'400':{'description':'Invalid request'},'401':{'description':'Unauthenticated'},'403':{'description':'Forbidden'},'404':{'description':'Not found'},'409':{'description':'Conflict'}}}
  if security:x['security']=[{'bearerAuth':[]}]
  paths.setdefault(path,{})[method]=x
  return x

def field(path,method,properties,required=(),content='application/json'):
  paths[path][method]['requestBody']={'required':True,'content':{content:{'schema':obj(properties,required)}}}

def addparam(path,method,name,where='query',schema=None,required=False):
  p={'name':name,'in':where,'required':required,'schema':schema or string}
  op=paths[path][method]; op.setdefault('parameters',[])
  op['parameters']=[x for x in op['parameters'] if not (x.get('name')==name and x.get('in')==where)]+[p]

def enum(*v):return {'type':'string','enum':list(v)}
email={'type':'string','format':'email'}
url={'type':'string','format':'uri'}
role=enum('User','Operator')
for path,summary,security in [('/ready','Database readiness',False),('/api/users/{id}','Get own profile or admin-accessible user',True),('/api/doctors/{id}','Get a verified doctor',False),('/api/departments/{id}','Get active department',False),('/api/clinics/{id}','Get active clinic',False),('/api/doctors/me','Get own doctor profile',True),('/api/prescriptions/appointment/{appointmentId}','Get own consultation prescription',True),('/api/audit/mine','Get own health-data access events',True),('/api/audit','Get audit events (admin)',True),('/api/admin/users','List users (admin)',True)]:simple(path,'get',summary,security)
for path,summary in [('/api/doctors/me','Update own doctor application'),('/api/prescriptions/{id}','Update own unissued prescription draft'),('/api/appointments/{id}/attendance','Mark consultation attendance'),('/api/admin/users/{id}','Update user role or status (admin)'),('/api/admin/doctors/{id}/verification','Update doctor verification (admin)'),('/api/admin/departments/{id}','Update department (admin)'),('/api/admin/clinics/{id}','Update clinic (admin)')]:simple(path,'patch',summary)
for path,summary in [('/api/admin/departments','Create department (admin)'),('/api/admin/clinics','Create clinic (admin)')]:simple(path,'post',summary)
simple('/api/admin/doctors','get','List doctor profiles including pending and removed (admin)')
simple('/api/admin/doctors','post','Create a pending doctor profile for an existing active operator (admin)')
paths['/api/admin/doctors']['post']['responses']['201']={'description':'Pending profile created'}
del paths['/api/admin/doctors']['post']['responses']['200']
simple('/api/admin/doctors/{id}','patch','Edit a doctor profile and require renewed verification (admin)')
simple('/api/admin/doctors/{id}','delete','Remove doctor from public listing while retaining history (admin)')
simple('/api/wishlist','get','List the authenticated patient wishlist')
simple('/api/wishlist','post','Save a verified specialist to the authenticated patient wishlist')
simple('/api/wishlist/{doctorId}','delete','Remove a specialist from the authenticated patient wishlist')
simple('/api/payments/{id}/invoice','get','Get verified invoice data for the owning patient or admin')
simple('/api/admin/departments','get','List all active and inactive departments (admin)')
simple('/api/admin/departments/{id}','delete','Deactivate department without deleting references (admin)')
field('/api/auth/register','post',{'name':string,'email':email,'password':{'type':'string','minLength':6,'maxLength':72,'description':'At least one uppercase and lowercase character; maximum 72 UTF-8 bytes.'},'role':role,'avatar':url},['name','email','password','role'])
field('/api/auth/login','post',{'email':email,'password':{'type':'string','format':'password'}},['email','password'])
field('/api/auth/google','post',{'credential':string,'role':role},['credential'])
field('/api/users/me','patch',{'name':string,'bio':string,'phone':string,'avatar':url})
profile={'professionalName':string,'department':objid,'qualifications':{'type':'array','items':string},'registrationNumber':string,'licenseDocuments':{'type':'array','items':url,'minItems':1},'location':string,'consultationFee':{'type':'number','minimum':0},'biography':string,'experience':{'type':'number','minimum':0}}
field('/api/doctors','post',profile,['professionalName','department','qualifications','registrationNumber','licenseDocuments','location','consultationFee'])
field('/api/doctors/me','patch',profile)
admin_profile={**profile,'licenseDocuments':{'type':'array','items':url,'maxItems':20,'description':'Optional; omission does not imply verified credentials.'}}
field('/api/admin/doctors','post',{'operatorId':objid,**admin_profile},['operatorId','professionalName','department','qualifications','registrationNumber','location','consultationFee'])
field('/api/admin/doctors/{id}','patch',admin_profile)
field('/api/wishlist','post',{'doctorId':objid},['doctorId'])
addparam('/api/admin/doctors','get','status',schema=enum('pending','verified','rejected'))
for name in ['page','limit']:addparam('/api/wishlist','get',name,schema={'type':'integer','minimum':1,'maximum':100 if name=='limit' else 100000})
for name in ['page','limit']:addparam('/api/admin/doctors','get',name,schema={'type':'integer','minimum':1,'maximum':100 if name=='limit' else 100000})
slot={'startAt':{'type':'string','format':'date-time','description':'ISO 8601 with timezone'},'endAt':{'type':'string','format':'date-time'},'fee':{'type':'number','minimum':0},'mode':enum('In-Person','Online')}
for method,path in [('post','/api/slots'),('patch','/api/slots/{id}')]:field(path,method,slot,slot)
addparam('/api/slots/available','get','doctor',schema=objid,required=True)
field('/api/appointments','post',{'slotId':objid,'doctorId':objid},['slotId','doctorId'])
field('/api/appointments/{id}/cancel','post',{'reason':string})
field('/api/appointments/{id}/progress','patch',{'status':enum('In-Progress','Completed'),'attended':{'type':'boolean'}},['status'])
field('/api/appointments/{id}/attendance','patch',{'attended':{'type':'boolean'}},['attended'])
field('/api/appointments/{id}/history-consent','patch',{'shareHistory':{'type':'boolean'}},['shareHistory'])
field('/api/records/symptoms','post',{'symptoms':{'type':'string','maxLength':5000}},['symptoms'])
pres={'details':string,'medicationInstructions':string,'consultationNotes':string}
field('/api/prescriptions','post',{'appointmentId':objid,**pres,'draft':{'type':'boolean','default':False,'description':'Set true to create an unissued draft; by default the prescription is issued immediately.'}},['appointmentId','details'])
field('/api/prescriptions/{id}','patch',pres)
field('/api/reviews','post',{'appointmentId':objid,'rating':{'type':'integer','minimum':1,'maximum':5},'feedback':string},['appointmentId','rating','feedback'])
field('/api/payments/initialize','post',{'appointmentId':objid},['appointmentId'])
field('/api/payments/reconcile','post',{'transactionId':string},['transactionId'])
for name in ['success','ipn']:
 field('/api/payments/'+name,'post',{'val_id':string},['val_id'],'application/x-www-form-urlencoded')
for name in ['fail','cancel']:
 field('/api/payments/'+name,'post',{'tran_id':string},[],'application/x-www-form-urlencoded')
field('/api/refunds','post',{'paymentId':objid,'reason':string},['paymentId','reason'])
field('/api/ai/triage','post',{'question':{'type':'string','minLength':5,'maxLength':2000}},['question'])
field('/api/contact','post',{'name':string,'email':email,'subject':string,'message':string},['name','email','subject','message'])
field('/api/admin/users/{id}','patch',{'role':enum('User','Operator','Admin'),'status':enum('active','suspended')})
field('/api/admin/doctors/{id}/verification','patch',{'verification':enum('pending','verified','rejected')},['verification'])
field('/api/admin/doctors/{id}/clinic','patch',{'clinicId':{'type':'string','nullable':True}},['clinicId'])
field('/api/admin/tickets/{id}','patch',{'status':enum('open','in-progress','closed')},['status'])
dep={'name':string,'description':string,'active':{'type':'boolean'}}
clinic={'name':string,'address':string,'contact':string,'description':string,'active':{'type':'boolean'}}
field('/api/admin/departments','post',dep,['name']);field('/api/admin/departments/{id}','patch',dep)
field('/api/admin/clinics','post',clinic,['name','address']);field('/api/admin/clinics/{id}','patch',clinic)
for pth,methods in paths.items():
 for method,op in methods.items():
  if method not in ['get','post','patch','delete','put']:continue
  op['operationId']=method+'_'+re.sub('[^A-Za-z0-9]+','_',pth).strip('_')
  op['tags']=[pth.split('/')[2] if pth.startswith('/api/') else 'health']
  for name in re.findall(r'{([^}]+)}',pth):addparam(pth,method,name,'path',objid,True)
  # Shared response envelopes are deliberately generic; endpoint data differs by route.
  if '200' in op.get('responses',{}):op['responses']['200']['content']={'application/json':{'schema':{'$ref':'#/components/schemas/Success'}}}
for path in ['/api/audit','/api/audit/mine']:
 for name in ['page','limit']:addparam(path,'get',name,schema={'type':'integer','minimum':1,'maximum':100 if name=='limit' else 100000})
addparam('/api/audit','get','patient',schema=objid)
d.setdefault('components',{}).setdefault('schemas',{})['Success']={'type':'object','required':['success','message','data'],'properties':{'success':{'type':'boolean','example':True},'message':string,'data':{}}}
# Redirects and downloadable text are not JSON success envelopes.
for name in ['success','fail','cancel']:
 op=paths['/api/payments/'+name]['post']; op['responses'].pop('200',None); op['responses']['303']={'description':'Browser redirected to configured frontend'}
paths['/api/prescriptions/{id}/notes/download']['get']['responses']['200']={'description':'Consultation note attachment','content':{'text/plain':{'schema':string}}}
for pth in ['/api/auth/register','/api/doctors','/api/slots','/api/appointments','/api/records/symptoms','/api/prescriptions','/api/reviews','/api/contact','/api/admin/departments','/api/admin/clinics']:
 op=paths[pth]['post']; op['responses']['201']={'description':'Created','content':{'application/json':{'schema':{'$ref':'#/components/schemas/Success'}}}}
paths['/api/refunds']['post']['responses']['202']={'description':'Accepted; gateway settlement pending','content':{'application/json':{'schema':{'$ref':'#/components/schemas/Success'}}}}
open(p,'w').write(json.dumps(d,indent=2)+'\n')
