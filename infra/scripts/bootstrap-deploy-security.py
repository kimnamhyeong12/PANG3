"""One-time IAM/edge hardening. Never reads or prints stored provider credentials."""
import os,json,subprocess,urllib.request,base64,pathlib
def aws(*args,payload=None):
    command=['aws',*args,'--output','json']
    if payload is not None:command+=['--cli-input-json',json.dumps(payload)]
    p=subprocess.run(command,capture_output=True,text=True)
    if p.returncode:raise RuntimeError('AWS security operation failed; inspect permissions without publishing credentials.')
    return json.loads(p.stdout) if p.stdout.strip() else {}
instance=os.environ['TARGET_INSTANCE'];group=os.environ['TARGET_GROUP'];region=os.environ['AWS_REGION']
node=aws('ec2','describe-instances','--instance-ids',instance)['Reservations'][0]['Instances'][0]
if group not in {x['GroupId'] for x in node['SecurityGroups']}:raise RuntimeError('Configured deployment security group is not attached; no rules changed.')
permissions=aws('ec2','describe-security-groups','--group-ids',group)['SecurityGroups'][0]['IpPermissions']
for p in permissions:
    if p.get('IpProtocol')!='tcp' or p.get('FromPort')!=p.get('ToPort') or p.get('FromPort') not in (22,8080):continue
    rule={k:p[k] for k in ['IpProtocol','FromPort','ToPort']}
    rule['IpRanges']=[{'CidrIp':r['CidrIp']} for r in p.get('IpRanges',[]) if r['CidrIp']=='0.0.0.0/0']
    rule['Ipv6Ranges']=[{'CidrIpv6':r['CidrIpv6']} for r in p.get('Ipv6Ranges',[]) if r['CidrIpv6']=='::/0']
    if rule['IpRanges'] or rule['Ipv6Ranges']:aws('ec2','revoke-security-group-ingress','--group-id',group,'--ip-permissions',json.dumps([rule]))
print('World-open administrative/API firewall rules removed; public HTTPS retained.')
parameters=aws('ssm','describe-parameters','--parameter-filters','Key=Name,Option=BeginsWith,Values=/sahagu/')['Parameters']
obsolete=[p['Name'] for p in parameters if p['Name'] in ['/sahagu/ors.api-key','/sahagu/gemini.api-key','/sahagu/gemini/api-key']]
if obsolete:aws('ssm','delete-parameters','--names',*obsolete)
print('Unused provider configuration removed without retrieving key values.')
account=aws('sts','get-caller-identity')['Account'];provider=f'arn:aws:iam::{account}:oidc-provider/token.actions.githubusercontent.com'
if provider not in {p['Arn'] for p in aws('iam','list-open-id-connect-providers')['OpenIDConnectProviderList']}:
    aws('iam','create-open-id-connect-provider','--url','https://token.actions.githubusercontent.com','--client-id-list','sts.amazonaws.com')
url=os.environ['ACTIONS_ID_TOKEN_REQUEST_URL']+'&audience=sts.amazonaws.com'
request=urllib.request.Request(url,headers={'Authorization':'Bearer '+os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']})
with urllib.request.urlopen(request,timeout=15) as response:token=json.load(response)['value']
encoded=token.split('.')[1];claims=json.loads(base64.urlsafe_b64decode(encoded+'='*(-len(encoded)%4)))
subject=claims['sub'];suffix=':ref:refs/heads/codex/search-diagnostics'
if not subject.endswith(suffix) or claims['repository']!='kimnamhyeong12/PANG3':raise RuntimeError('Unexpected bootstrap workflow identity; no deployment role created.')
subject=subject[:-len(suffix)]+':ref:refs/heads/main'
trust={'Version':'2012-10-17','Statement':[{'Effect':'Allow','Principal':{'Federated':provider},'Action':'sts:AssumeRoleWithWebIdentity','Condition':{'StringEquals':{'token.actions.githubusercontent.com:aud':'sts.amazonaws.com','token.actions.githubusercontent.com:sub':subject}}}]}
role='PinworkGitHubDeploy'
existing=aws('iam','list-roles')['Roles']
if role in {r['RoleName'] for r in existing}:aws('iam','update-assume-role-policy','--role-name',role,'--policy-document',json.dumps(trust))
else:aws('iam','create-role','--role-name',role,'--assume-role-policy-document',json.dumps(trust),'--max-session-duration','3600')
policy={'Version':'2012-10-17','Statement':[{'Effect':'Allow','Action':['ec2:DescribeInstances'],'Resource':'*'},{'Effect':'Allow','Action':['ec2:AuthorizeSecurityGroupIngress','ec2:RevokeSecurityGroupIngress'],'Resource':f'arn:aws:ec2:{region}:{account}:security-group/{group}'}]}
aws('iam','put-role-policy','--role-name',role,'--policy-name','PinworkDeployOnly','--policy-document',json.dumps(policy))
record=f'arn:aws:iam::{account}:role/{role}'.encode()
encrypted=subprocess.run(['openssl','pkeyutl','-encrypt','-pubin','-inkey','infra/keys/security-bootstrap-public.pem','-pkeyopt','rsa_padding_mode:oaep','-pkeyopt','rsa_oaep_md:sha256'],input=record,capture_output=True,check=True).stdout
print('SECURITY_ROLE_CIPHERTEXT='+base64.b64encode(encrypted).decode())
print('Main-branch-only short-lived deployment role prepared. No provider key values were accessed.')
