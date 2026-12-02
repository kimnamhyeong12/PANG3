"""Replace only the configured instance root using an encrypted, consistent copy.

The maintenance workflow must first restore-check a DB backup and stop application
writers. EC2 root replacement retains network identity. Original disk is retained.
"""
import subprocess,json,os,time,pathlib,base64,sys
def aws(*args,allow_dry_run=False):
    p=subprocess.run(['aws',*args,'--output','json'],capture_output=True,text=True)
    if p.returncode:
        if allow_dry_run and 'DryRunOperation' in p.stderr:return {}
        raise RuntimeError('Encrypted root maintenance failed; resource details were not published.')
    return json.loads(p.stdout) if p.stdout.strip() else {}
instance=os.environ['TARGET_INSTANCE'];region=os.environ['AWS_REGION']
state_file=pathlib.Path(os.environ.get('RUNNER_TEMP','.'))/'pinwork-volume-state.json'
node=aws('ec2','describe-instances','--instance-ids',instance)['Reservations'][0]['Instances'][0]
root=next(x['Ebs']['VolumeId'] for x in node['BlockDeviceMappings'] if x['DeviceName']==node['RootDeviceName'])
volume=aws('ec2','describe-volumes','--volume-ids',root)['Volumes'][0]
if volume['Encrypted']:
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'],'a') as out:out.write('needed=false\n')
    print('Root volume is already encrypted; no replacement performed.');raise SystemExit(0)
skeleton=aws('ec2','create-replace-root-volume-task','--generate-cli-skeleton','input')
if 'VolumeId' not in skeleton:raise RuntimeError('AWS CLI lacks reviewed root replacement support; original root unchanged.')
aws('ec2','create-replace-root-volume-task','--instance-id',instance,'--dry-run',allow_dry_run=True)
if '--preflight' in sys.argv:
    aws('ec2','create-snapshot','--volume-id',root,'--dry-run',allow_dry_run=True)
    aws('ec2','create-volume','--size',str(volume['Size']),'--availability-zone',volume['AvailabilityZone'],'--volume-type','gp3','--encrypted','--dry-run',allow_dry_run=True)
    with open(os.environ['GITHUB_OUTPUT'],'a') as out:out.write('needed=true\n')
    print('Encrypted root replacement preflight passed; application has not been paused.');raise SystemExit(0)
def wait(service,waiter,*args):
    # Initial EBS snapshots can legitimately exceed the CLI ten-minute waiter.
    if service=='ec2' and waiter=='snapshot-completed':
        snapshot_id=args[1]
        for attempt in range(160):
            status=aws('ec2','describe-snapshots','--snapshot-ids',snapshot_id)['Snapshots'][0]['State']
            if status=='completed':return
            if status=='error':raise RuntimeError('Storage snapshot entered error state; original root retained.')
            if attempt%12==0:print('Waiting for EBS preparation; original disk retained.',flush=True)
            time.sleep(15)
        raise RuntimeError('Storage preparation exceeded forty minutes; original root retained.')
    p=subprocess.run(['aws',service,'wait',waiter,*args],capture_output=True,text=True)
    if p.returncode:raise RuntimeError('Storage preparation timeout; original root retained.')

def report(record):
    payload=json.dumps(record).encode()
    cipher=subprocess.run(['openssl','pkeyutl','-encrypt','-pubin','-inkey','infra/keys/security-bootstrap-public.pem','-pkeyopt','rsa_padding_mode:oaep','-pkeyopt','rsa_oaep_md:sha256'],input=payload,capture_output=True,check=True).stdout
    print('SECURITY_VOLUME_CIPHERTEXT='+base64.b64encode(cipher).decode(),flush=True)

if '--prepare' in sys.argv:
    # This online checkpoint is NEVER used as the final root. Once writers
    # stop, a fresh snapshot includes every intervening database change.
    snapshots=aws('ec2','describe-snapshots','--owner-ids','self','--filters',f'Name=volume-id,Values={root}','Name=tag:Purpose,Values=security-encryption-migration')['Snapshots']
    snapshots=[x for x in snapshots if x['State'] in ('pending','completed')]
    if snapshots:seed=max(snapshots,key=lambda x:x['StartTime'])['SnapshotId']
    else:
        seed=aws('ec2','create-snapshot','--volume-id',root,'--description','Pinwork online encryption preparation','--tag-specifications',json.dumps([{'ResourceType':'snapshot','Tags':[{'Key':'Purpose','Value':'security-encryption-migration'}]}]))['SnapshotId']
    report({'warmSourceSnapshot':seed})
    wait('ec2','snapshot-completed','--snapshot-ids',seed)
    warm_tags=json.dumps([{'ResourceType':'snapshot','Tags':[{'Key':'Purpose','Value':'security-encryption-warmup'},{'Key':'SourceVolume','Value':root}]}])
    copies=aws('ec2','describe-snapshots','--owner-ids','self','--filters','Name=tag:Purpose,Values=security-encryption-warmup',f'Name=tag:SourceVolume,Values={root}')['Snapshots']
    copies=[x for x in copies if x['State'] in ('pending','completed')]
    if copies:warm=max(copies,key=lambda x:x['StartTime'])['SnapshotId']
    else:warm=aws('ec2','copy-snapshot','--source-region',region,'--source-snapshot-id',seed,'--encrypted','--description','Pinwork online encrypted preparation','--tag-specifications',warm_tags)['SnapshotId']
    report({'warmEncryptedSnapshot':warm})
    wait('ec2','snapshot-completed','--snapshot-ids',warm)
    print('Online encrypted preparation complete; a fresh paused-writer snapshot is still required.',flush=True)
    raise SystemExit(0)

if os.environ.get('BACKUP_AND_WRITERS_VERIFIED')!='true':raise RuntimeError('Verified backup and paused application writers are required.')

tags=json.dumps([{'ResourceType':'snapshot','Tags':[{'Key':'Application','Value':'Pinwork'},{'Key':'Purpose','Value':'security-encryption-migration'}]}])
snapshot=aws('ec2','create-snapshot','--volume-id',root,'--description','Pinwork verified writer-paused root migration','--tag-specifications',tags)['SnapshotId']
report({'sourceSnapshot':snapshot})
print('Consistent root snapshot requested; waiting for encrypted replacement preparation.',flush=True)
wait('ec2','snapshot-completed','--snapshot-ids',snapshot)
encrypted=aws('ec2','copy-snapshot','--source-region',region,'--source-snapshot-id',snapshot,'--encrypted','--description','Pinwork encrypted recovery snapshot')['SnapshotId']
report({'encryptedSnapshot':encrypted})
wait('ec2','snapshot-completed','--snapshot-ids',encrypted)
replacement=aws('ec2','create-volume','--snapshot-id',encrypted,'--availability-zone',volume['AvailabilityZone'],'--volume-type','gp3','--encrypted')['VolumeId']
report({'newVolume':replacement})
wait('ec2','volume-available','--volume-ids',replacement)
task=aws('ec2','create-replace-root-volume-task','--instance-id',instance,'--volume-id',replacement,'--no-delete-replaced-root-volume')['ReplaceRootVolumeTask']['ReplaceRootVolumeTaskId']
print('Encrypted root replacement requested; original disk retained for recovery.')
for _ in range(120):
    status=aws('ec2','describe-replace-root-volume-tasks','--replace-root-volume-task-ids',task)['ReplaceRootVolumeTasks'][0]['TaskState']
    if status=='succeeded':break
    if status in ['failed','failed-detached']:raise RuntimeError('Root replacement did not complete; original disk retained for recovery.')
    time.sleep(10)
else:raise RuntimeError('Root replacement timeout; inspect maintenance status before further changes.')
new_node=aws('ec2','describe-instances','--instance-ids',instance)['Reservations'][0]['Instances'][0]
new_root=next(x['Ebs']['VolumeId'] for x in new_node['BlockDeviceMappings'] if x['DeviceName']==node['RootDeviceName'])
assert new_root==replacement and aws('ec2','describe-volumes','--volume-ids',new_root)['Volumes'][0]['Encrypted']
assert new_node.get('PublicIpAddress')==node.get('PublicIpAddress'),'Unexpected network identity change'
record=json.dumps({'oldVolume':root,'newVolume':replacement,'sourceSnapshot':snapshot,'encryptedSnapshot':encrypted,'task':task}).encode()
state_file.write_bytes(record);state_file.chmod(0o600)
encrypted_record=subprocess.run(['openssl','pkeyutl','-encrypt','-pubin','-inkey','infra/keys/security-bootstrap-public.pem','-pkeyopt','rsa_padding_mode:oaep','-pkeyopt','rsa_oaep_md:sha256'],input=record,capture_output=True,check=True).stdout
print('SECURITY_VOLUME_CIPHERTEXT='+base64.b64encode(encrypted_record).decode())
print('Encrypted root volume verified; IP address preserved; original recovery disk retained.')
