# F01. Local masked input for Windows sessions without an interactive console.
function Read-StockFlowPassword {
    param([string]$Role, [string]$RetailLogin)
    Add-Type -AssemblyName System.Windows.Forms
    $dialog = New-Object Windows.Forms.Form
    $dialog.Text = 'StockFlow | Synthetic Market'
    $dialog.StartPosition = 'CenterScreen'
    $dialog.FormBorderStyle = 'FixedDialog'
    $dialog.MaximizeBox = $false
    $dialog.MinimizeBox = $false
    $dialog.ClientSize = [Drawing.Size]::new(430,230)
    $dialog.AutoScaleMode = 'Font'
    $title = New-Object Windows.Forms.Label
    $title.SetBounds(20,15,390,36)
    $title.Text = "Local account demo.owner. Choose 15-128 characters with at least five distinct characters. Keep this password private."
    if ($Role) {
        $dialog.TopMost = $true
        $title.Text = if ($Role -eq 'owner') { 'Enter your EXISTING demo.owner password twice to invite the two missing demo accounts. Your password will not change.' } else { "Choose a NEW private password for demo.$Role (15-128 characters, at least five distinct characters)." }
    }
    if ($RetailLogin) {
        $dialog.Text = 'StockFlow | Synthetic India Market | Local retail demo'
        $dialog.TopMost = $true
        $title.Text = "Choose a NEW private password for $RetailLogin (15-128 characters, at least five distinct characters)."
    }
    $dialog.Controls.Add($title)
    $boxes = foreach ($i in 0,1) {
        $label = New-Object Windows.Forms.Label
        $label.SetBounds(20,(55 + 60*$i),390,20)
        $label.Text = @('Owner password','Confirm password')[$i]
        if ($Role -and !$i) { $label.Text = "demo.$Role password" }
        if ($RetailLogin -and !$i) { $label.Text = "$RetailLogin password" }
        $box = New-Object Windows.Forms.TextBox
        $box.SetBounds(20,(75 + 60*$i),390,24)
        $box.UseSystemPasswordChar = $true
        $dialog.Controls.Add($label)
        $dialog.Controls.Add($box)
        $box
    }
    $submit = New-Object Windows.Forms.Button
    $submit.SetBounds(245,180,165,32)
    $submit.Text = 'Set up local demo'
    if ($Role) { $submit.Text = if ($Role -eq 'cashier') { 'Create missing staff' } else { 'Continue' } }
    if ($RetailLogin) { $submit.Text = "Save private password" }
    $submit.Add_Click({
        if ($boxes[0].Text.Length -lt 15 -or ![string]::Equals($boxes[0].Text,$boxes[1].Text)) {
            [void][Windows.Forms.MessageBox]::Show('Enter matching passphrases of at least 15 characters.')
            return
        }
        $dialog.DialogResult = 'OK'
    })
    $dialog.AcceptButton = $submit
    $dialog.Controls.Add($submit)
    try {
        if ($dialog.ShowDialog() -eq 'OK') {
            foreach ($box in $boxes) { ConvertTo-SecureString $box.Text -AsPlainText -Force }
        }
    } finally {
        foreach ($box in $boxes) { $box.Clear() }
        $dialog.Dispose()
    }
}
