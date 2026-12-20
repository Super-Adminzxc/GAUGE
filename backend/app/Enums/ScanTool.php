<?php

namespace App\Enums;

enum ScanTool: string
{
    case Zap = 'zap';
    case Nmap = 'nmap';
    case Burp = 'burp';
    case Nuclei = 'nuclei';
    case Sslyze = 'sslyze';
}
