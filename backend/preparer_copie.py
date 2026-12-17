"""Adapte un export Apps Script dans un NOUVEAU dossier local, sans connexion réseau."""
import argparse
from pathlib import Path
import shutil
import subprocess
import tempfile

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('export',type=Path)
    parser.add_argument('destination',type=Path)
    args = parser.parse_args()
    source = args.export.resolve()
    target = args.destination.resolve()
    if target.exists() or source==target or source in target.parents:
        parser.error('Choisis un nouveau dossier en dehors de ton export.')
    if not (source/'Code.gs').is_file() or not (source/'appsscript.json').is_file():
        parser.error('Fournis un export complet avec Code.gs et appsscript.json.')
    here = Path(__file__).resolve().parent
    target.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as temp:
        dest=Path(temp)/'serveur'
        shutil.copytree(source,dest,ignore=shutil.ignore_patterns('.git','.clasp.json','node_modules'))
        subprocess.run(['git','apply','--no-index',str(here/'Code.phase1.patch')],cwd=dest,check=True)
        for f in dest.glob('*.gs'):
            if f.name.startswith('Runner') and (here/f.name).is_file():
                continue
            content=f.read_text()
            if 'GmailApp.sendEmail' in content:
                raise ValueError(f'Adapte l’envoi Gmail de {f.name} au mode isolé avant raccordement.')
            if 'MailApp.sendEmail(' in content:
                f.write_text(content.replace('MailApp.sendEmail(', 'runnerSendEmail_('))
        for f in here.glob('Runner*.gs'):
            shutil.copyfile(f,dest/f.name)
        for src,name in [('runner-planning.js','RunnerPlanning.gs'),('runner-operational.js','RunnerOperational.gs')]:
            shutil.copyfile(here.parent/'js'/src,dest/name)
        dest.rename(target)
if __name__=='__main__':
    main()
