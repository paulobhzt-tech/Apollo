"""Synthetic data, ordered independently of the actual database."""
def destinations():
    return [dict(key=k,id=i,name=n,sort=s,auto_print=True) for s,(k,i,n) in enumerate([
        ('cozinha','3bbbc0e3-6be8-4546-a943-b822d6c1c867','Cozinha quente'),
        ('churrasqueira','f70f0226-16cc-46b5-9155-35d86d99c693','Churrasqueira'),
        ('forno','78d77ca0-aa75-45a1-9d87-3a28e9fc42c0','Forno pizzaria'),
        ('bar','c55169ad-6ff4-4859-bc45-e52c4a34e3d2','Bar / Bebidas'),
    ])]


def origins():
    return [dict(key='consumer-espeteria-1',name='Cozinha principal'),
            dict(key='consumer-espeteria-2',name='Bar')]


def station(i):
    return 'consumer-espeteria-1' if i<37 else 'consumer-espeteria-2' if i<53 else ''
