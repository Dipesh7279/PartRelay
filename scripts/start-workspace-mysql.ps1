param(
    [string]$MySqlServer = 'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqld.exe'
)

$ErrorActionPreference = 'Stop'
$partrelayRoot = Split-Path -Parent $PSScriptRoot
$partrelayDatabase = Join-Path $partrelayRoot '.mysql-local'
$partrelayData = Join-Path $partrelayDatabase 'data'
$partrelayLog = Join-Path $partrelayDatabase 'mysql.log'
if (!(Test-Path -LiteralPath (Join-Path $partrelayData 'mysql') -PathType Container)) {
    throw 'The isolated workspace instance is missing. Follow the clean checkout MySQL setup in README.md.'
}
if (!(Test-Path -LiteralPath $MySqlServer -PathType Leaf)) {
    throw 'MySQL Server could not be found. Set the MySqlServer parameter to its mysqld.exe path.'
}

function Test-PartRelayMySqlPort {
    $client = [System.Net.Sockets.TcpClient]::new()
    try {
        $client.Connect('127.0.0.1', 33316)
        return $true
    } catch [System.Net.Sockets.SocketException] {
        return $false
    } finally {
        $client.Dispose()
    }
}

if (Test-PartRelayMySqlPort) {
    Write-Output 'The local database port 33316 is listening.'
    return
}
$partrelayArgs = "--no-defaults --datadir=""$partrelayData"" --log-error=""$partrelayLog"" --port=33316 --bind-address=127.0.0.1 --mysqlx=OFF --default-time-zone=+00:00 --innodb-buffer-pool-size=64M"
Start-Process -FilePath $MySqlServer -ArgumentList $partrelayArgs -WindowStyle Hidden
for ($attempt = 0; $attempt -lt 30; $attempt++) {
    if (Test-PartRelayMySqlPort) {
        Write-Output 'The isolated workspace database is listening on 127.0.0.1:33316.'
        return
    }
    Start-Sleep -Milliseconds 300
}
throw "The isolated database did not start. Check $partrelayLog."
