from pydantic import BaseModel,Field
class LoginIn(BaseModel): username:str; password:str
class BotIn(BaseModel): name:str=Field(min_length=1,max_length=120); token:str=Field(min_length=20)
class CampaignIn(BaseModel): bot_id:int; title:str=Field(min_length=1,max_length=180); message:str=Field(min_length=1,max_length=4096)
