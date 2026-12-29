[CmdletBinding(DefaultParameterSetName='Approve')]
param(
  [Parameter(Mandatory,ParameterSetName='Approve')]
  [ValidatePattern('^[A-Fa-f0-9]{8}$')][string]$Code,
  [Parameter(Mandatory,ParameterSetName='Revoke')][switch]$RevokeAll
)
$ErrorActionPreference = 'Stop'
$secret = Get-Content -LiteralPath (Join-Path $env:LOCALAPPDATA 'Lochanglab/admin.dpapi') | ConvertTo-SecureString
$cred = [PSCredential]::new('admin',$secret)
$headers = @{Authorization='Bearer '+$cred.GetNetworkCredential().Password}
$action='approve'
if($RevokeAll){$action='revoke'} else {$headers['X-Pair-Code']=$Code.ToUpperInvariant()}
$r=Invoke-WebRequest -UseBasicParsing -Method Post -MaximumRedirection 0 -Uri "https://lochanglab-setting-advisor.sev1004.workers.dev/internal/usage?action=$action" -Headers $headers
if($r.StatusCode -ne 204){throw 'Unexpected admin response'}
Write-Output "$action OK"
