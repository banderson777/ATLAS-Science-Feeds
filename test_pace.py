import unittest
from pace import validate_request
class PaceTests(unittest.TestCase):
 def test_request(self):
  r={'shortName':'PACE_OCI_L3M_BGC','version':'3.2','start':'2026-01-01','end':'2026-01-02','bounds':[-75,30,-70,40]}
  self.assertIs(validate_request(r),r)
  for changed in ({'shortName':'bad'},{'version':''},{'bounds':[0,0,0,5]},{'start':'2027-01-01'}):
   with self.assertRaises(ValueError):validate_request({**r,**changed})
if __name__=='__main__':unittest.main()
